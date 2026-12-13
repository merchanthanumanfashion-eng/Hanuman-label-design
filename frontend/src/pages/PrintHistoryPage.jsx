import React, { useEffect, useState } from 'react';
import { RefreshCw, Printer, CheckCircle2, XCircle, Clock, Loader2 } from 'lucide-react';
import api from '../services/api';

function StatusBadge({ status }) {
  if (status === 'printed') {
    return (
      <span className="badge badge-success" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <CheckCircle2 size={12} /> Printed
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="badge badge-danger" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <XCircle size={12} /> Failed
      </span>
    );
  }
  if (status === 'printing') {
    return (
      <span className="badge badge-blue" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
        <Loader2 size={12} /> Printing
      </span>
    );
  }
  return (
    <span className="badge badge-warning" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <Clock size={12} /> Waiting
    </span>
  );
}

export default function PrintHistoryPage() {
  const [jobs, setJobs] = useState([]);
  const [agentStatus, setAgentStatus] = useState({ online: false, lastSeen: null });
  const [loading, setLoading] = useState(true);
  const [reprintingId, setReprintingId] = useState('');
  const [msg, setMsg] = useState('');

  const fetchData = async () => {
    try {
      const [jobsRes, statusRes] = await Promise.all([
        api.get('/print-agent/jobs'),
        api.get('/print-agent/status')
      ]);
      setJobs(jobsRes.data.jobs || []);
      setAgentStatus(statusRes.data || { online: false, lastSeen: null });
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 4000);
    return () => clearInterval(timer);
  }, []);

  const handleReprint = async (jobId) => {
    setReprintingId(jobId);
    setMsg('');
    try {
      const res = await api.post(`/print-agent/jobs/${jobId}/reprint`);
      setMsg(`Reprint queued (${res.data.job?.labelName || 'Label'}).`);
      await fetchData();
    } catch (err) {
      setMsg(err.response?.data?.error || 'Reprint failed');
    } finally {
      setReprintingId('');
    }
  };

  return (
    <div>
      <div className="editorial-header">
        <div>
          <div className="editorial-kicker">Office Printer Queue</div>
          <h1 className="editorial-title">Print History</h1>
          <p className="editorial-subtitle">
            Last 50 jobs sent to TVSE ILP 5210 (TSPL) via the office Print Agent.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className={`badge ${agentStatus.online ? 'badge-success' : 'badge-danger'}`}>
            Printer Agent: {agentStatus.online ? 'Online' : 'Offline'}
          </span>
          <button className="btn btn-outline btn-sm" onClick={fetchData}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {agentStatus.lastSeen && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
          Last heartbeat: {new Date(agentStatus.lastSeen).toLocaleString()}
        </div>
      )}

      {msg && (
        <div style={{ padding: '10px 14px', borderRadius: 8, background: 'rgba(15, 118, 110, 0.1)', color: 'var(--status-success)', fontSize: 13, marginBottom: 16 }}>
          {msg}
        </div>
      )}

      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Copies</th>
                <th>Status</th>
                <th>Error</th>
                <th>Created By</th>
                <th>Created At</th>
                <th>Printed At</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    Loading print history...
                  </td>
                </tr>
              ) : jobs.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    No print jobs queued yet. Print a label from Label Studio to see it here.
                  </td>
                </tr>
              ) : (
                jobs.map((job) => (
                  <tr key={job._id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{job.labelName}</td>
                    <td className="mono">{job.copies}</td>
                    <td><StatusBadge status={job.status} /></td>
                    <td style={{ color: 'var(--status-danger)', fontSize: 12, maxWidth: 260 }}>
                      {job.errorMessage || '—'}
                    </td>
                    <td>{job.createdBy || '—'}</td>
                    <td style={{ fontSize: 12 }}>{job.createdAt ? new Date(job.createdAt).toLocaleString() : '—'}</td>
                    <td style={{ fontSize: 12 }}>{job.printedAt ? new Date(job.printedAt).toLocaleString() : '—'}</td>
                    <td>
                      <button
                        className="btn btn-outline btn-sm"
                        disabled={reprintingId === job._id}
                        onClick={() => handleReprint(job._id)}
                      >
                        <Printer size={13} /> {reprintingId === job._id ? 'Queuing...' : 'Reprint'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
