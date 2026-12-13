# Hanuman Fashion — Office Print Agent

Local Windows Print Agent for **TVSE ILP 5210 (TSPL)** via MongoDB Atlas queue.
Reads jobs directly from `printJobs` in MongoDB Atlas (so Render can sleep freely) and sends raw TSPL over TCP (`9100`).

## 1. Install Node.js
1. Download the LTS installer from https://nodejs.org and install it.
2. Open Command Prompt and verify: `node -v`

## 2. Configure `.env`
Copy `.env.example` to `.env` and fill in your values:
```env
MONGODB_URI=mongodb+srv://print_agent_user:YOUR_PASSWORD@cluster0.rjlhyav.mongodb.net/hanuman_fashion?retryWrites=true&w=majority
PRINTER_IP=192.168.1.50
PRINTER_PORT=9100
POLL_INTERVAL_MS=2000
HEARTBEAT_INTERVAL_MS=30000
AGENT_ID=office-tvse-5210
AGENT_NAME=TVSE ILP 5210 (TSPL)
```

## 3. Install & Test
```cmd
npm install
npm run test-print
npm start
```
- `npm run test-print` sends one `"TEST OK"` + date/time label directly to `PRINTER_IP:PRINTER_PORT` without needing the website.
- `npm start` connects to MongoDB Atlas, sends heartbeats to `printAgents`, and prints queued jobs.

## 4. Auto-Start on Windows (PM2)
Run Command Prompt **as Administrator** in this folder:
```cmd
npm install -g pm2 pm2-windows-startup
pm2-startup install
pm2 start ecosystem.config.js
pm2 save
```

## 5. Logs & Troubleshooting
- Daily logs are stored in `logs/` and automatically deleted after 7 days.
- Check status: `pm2 status`
- View logs: `pm2 logs hanuman-print-agent`
- Restart: `pm2 restart hanuman-print-agent`
