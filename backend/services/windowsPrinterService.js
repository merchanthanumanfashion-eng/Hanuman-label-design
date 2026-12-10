const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const net = require('net');

function listSystemPrinters() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve([]);
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', 'Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus | ConvertTo-Json -Compress'],
      { timeout: 6000 },
      (err, stdout) => {
        if (err || !stdout) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } catch {
          resolve([]);
        }
      }
    );
  });
}

function sendRawToTcpPort(host, port, rawData) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port: Number(port) || 9100, timeout: 6000 }, () => {
      const writeCb = () => {
        socket.end();
        resolve({ ok: true, output: `SENT_TCP_${host}:${port}` });
      };
      if (Buffer.isBuffer(rawData)) {
        socket.write(rawData, writeCb);
      } else {
        socket.write(rawData, 'utf8', writeCb);
      }
    });
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`Printer at ${host}:${port} timed out`));
    });
    socket.on('error', (err) => {
      reject(new Error(`Printer connection failed (${host}:${port}): ${err.message}`));
    });
  });
}

async function sendRawToWindowsPrinter(printerName, rawData) {
  // Check if printerName maps to a TCP/IP port (e.g. 192.168.0.105)
  const printers = await listSystemPrinters();
  let match = printers.find((p) => p.Name === printerName);

  // If the selected printer is on a WSD port (or not found), prefer any active TSPL/TVSE/TSC printer on an IP port
  if (!match || /^WSD-/i.test(String(match.PortName || ''))) {
    const ipThermal = printers.find(
      (p) => /TVSE|TSC|TSPL|ZENPERT/i.test(p.Name || p.DriverName) && /^\d{1,3}(\.\d{1,3}){3}$/.test(String(p.PortName || '').trim())
    );
    if (ipThermal) {
      match = ipThermal;
    }
  }

  if (match && /^\d{1,3}(\.\d{1,3}){3}$/.test(String(match.PortName || '').trim())) {
    return sendRawToTcpPort(match.PortName.trim(), 9100, rawData);
  }

  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(new Error('Direct Windows spooler printing is only supported on Windows'));
    }
    const tmpFile = path.join(os.tmpdir(), `tspl_${Date.now()}.prn`);
    if (Buffer.isBuffer(rawData)) {
      fs.writeFileSync(tmpFile, rawData);
    } else {
      fs.writeFileSync(tmpFile, rawData, 'utf8');
    }

    const psScript = `
$ErrorActionPreference = 'Stop'
$printerName = '${String(printerName).replace(/'/g, "''")}'
$filePath = '${tmpFile.replace(/'/g, "''")}'
Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Runtime.InteropServices;

public class RawPrinterHelper {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi)]
  public static extern bool OpenPrinter(string szPrinter, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", EntryPoint = "ClosePrinter", SetLastError = true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, Int32 level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
  [DllImport("winspool.Drv", EntryPoint = "EndDocPrinter", SetLastError = true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "StartPagePrinter", SetLastError = true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "EndPagePrinter", SetLastError = true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint = "WritePrinter", SetLastError = true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, Int32 dwCount, out Int32 dwWritten);

  public static bool SendFileToPrinter(string szPrinterName, string szFileName) {
    byte[] bytes = File.ReadAllBytes(szFileName);
    IntPtr hPrinter = IntPtr.Zero;
    DOCINFOA di = new DOCINFOA();
    di.pDocName = "HANUMAN FASHION TSPL Label";
    di.pDataType = "RAW";
    if (!OpenPrinter(szPrinterName.Normalize(), out hPrinter, IntPtr.Zero)) return false;
    bool success = false;
    if (StartDocPrinter(hPrinter, 1, di)) {
      if (StartPagePrinter(hPrinter)) {
        IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
        int dwWritten = 0;
        success = WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out dwWritten);
        Marshal.FreeCoTaskMem(pUnmanagedBytes);
        EndPagePrinter(hPrinter);
      }
      EndDocPrinter(hPrinter);
    }
    ClosePrinter(hPrinter);
    return success;
  }
}
"@
$ok = [RawPrinterHelper]::SendFileToPrinter($printerName, $filePath)
if (-not $ok) { throw "Failed to send raw TSPL job to Windows printer: $printerName" }
Write-Output "SENT_OK"
`;

    execFile('powershell.exe', ['-NoProfile', '-Command', psScript], { timeout: 12000 }, (err, stdout, stderr) => {
      try { fs.unlinkSync(tmpFile); } catch { }
      if (err) {
        return reject(new Error(stderr || err.message || 'Windows spooler error'));
      }
      resolve({ ok: true, output: stdout.trim() });
    });
  });
}

function printImagesViaWindowsDriver(printerName, imagePaths, options = {}) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(new Error('Windows driver printing is only supported on Windows'));
    }
    const widthMm = Number(options.widthMm) || 70;
    const heightMm = Number(options.heightMm) || 50;
    const paperW = Math.round((widthMm / 25.4) * 100);
    const paperH = Math.round((heightMm / 25.4) * 100);
    const copies = Math.max(1, Number(options.copies) || 1);
    const escapedPaths = imagePaths.map((p) => `'${String(p).replace(/'/g, "''")}'`).join(',');

    const psScript = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$printerName = '${String(printerName).replace(/'/g, "''")}'
$paths = @(${escapedPaths})
$idx = 0

$pd = New-Object System.Drawing.Printing.PrintDocument
$pd.PrinterSettings.PrinterName = $printerName
if (-not $pd.PrinterSettings.IsValid) {
  throw "Invalid or disconnected Windows printer: $printerName"
}
$pd.PrinterSettings.Copies = ${copies}
$pd.OriginAtMargins = $false
$pd.DefaultPageSettings.Landscape = $false
$pd.DefaultPageSettings.Margins = New-Object System.Drawing.Printing.Margins(0, 0, 0, 0)
$pd.DefaultPageSettings.PaperSize = New-Object System.Drawing.Printing.PaperSize("Label${widthMm}x${heightMm}", ${paperW}, ${paperH})

$pd.add_PrintPage({
  param($sender, $e)
  $imgPath = $paths[$script:idx]
  $img = [System.Drawing.Image]::FromFile($imgPath)
  try {
    $e.Graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
    $e.Graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
    $clip = $e.Graphics.VisibleClipBounds
    $targetW = [Math]::Min($clip.Width, [float]$e.PageBounds.Width)
    $targetH = [Math]::Min($clip.Height, [float]$e.PageBounds.Height)
    $e.Graphics.DrawImage($img, [float]0, [float]0, $targetW, $targetH)
  } finally {
    $img.Dispose()
  }
  $script:idx++
  $e.HasMorePages = ($script:idx -lt $paths.Count)
})

$pd.Print()
Write-Output "DRIVER_PRINT_OK"
`;

    execFile('powershell.exe', ['-NoProfile', '-Command', psScript], { timeout: 15000 }, (err, stdout, stderr) => {
      if (err) {
        return reject(new Error(stderr || err.message || 'Windows driver print failed'));
      }
      resolve({ ok: true, output: stdout.trim() });
    });
  });
}

module.exports = { listSystemPrinters, sendRawToWindowsPrinter, printImagesViaWindowsDriver };
