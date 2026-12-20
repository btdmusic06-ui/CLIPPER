import { useEffect, useState } from 'react';
import { Plus, Shield, Trash2, Users } from 'lucide-react';
import * as api from '../lib/api';
import type { AuditLogEntry, TeamItem, TeamMember } from '../lib/types';

export function TeamsView({ offline }: { offline: boolean }) {
  const [teams, setTeams] = useState<TeamItem[]>([]);
  const [activeTeamId, setActiveTeamId] = useState<string>('');
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [teamName, setTeamName] = useState('');
  const [memberEmail, setMemberEmail] = useState('');
  const [memberRole, setMemberRole] = useState<'admin' | 'editor' | 'viewer'>('editor');
  const [status, setStatus] = useState('');

  async function loadTeams() {
    if (offline) return;
    try {
      const list = await api.listTeams();
      setTeams(list);
      if (list.length && !activeTeamId) setActiveTeamId(list[0].id);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load teams');
    }
  }

  async function loadTeamDetails(id: string) {
    if (!id || offline) return;
    try {
      const [m, l] = await Promise.all([api.listTeamMembers(id), api.listTeamAuditLogs(id)]);
      setMembers(m);
      setLogs(l);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Could not load team details');
    }
  }

  useEffect(() => {
    void loadTeams();
  }, [offline]);

  useEffect(() => {
    if (activeTeamId) void loadTeamDetails(activeTeamId);
  }, [activeTeamId, offline]);

  async function onCreateTeam() {
    if (!teamName.trim()) return;
    try {
      const t = await api.createTeam(teamName.trim());
      setTeamName('');
      await loadTeams();
      setActiveTeamId(t.id);
      setStatus('Team created');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Create team failed');
    }
  }

  async function onAddMember() {
    if (!activeTeamId || !memberEmail.trim()) return;
    try {
      await api.addTeamMember(activeTeamId, memberEmail.trim(), memberRole);
      setMemberEmail('');
      await loadTeamDetails(activeTeamId);
      setStatus('Member added');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Add member failed');
    }
  }

  async function onRemoveMember(memberId: string) {
    if (!activeTeamId) return;
    try {
      await api.removeTeamMember(activeTeamId, memberId);
      await loadTeamDetails(activeTeamId);
      setStatus('Member removed');
    } catch (e) {
      setStatus(e instanceof Error ? e.message : 'Remove member failed');
    }
  }

  if (offline) {
    return (
      <div className="max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPPER backend offline</p>
        <p className="text-xs text-amber-200/80">Start <code>python -m clipper.serve</code> to manage Teams, RBAC roles, and SQLite audit logs.</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-white">Team Workspace, RBAC &amp; Audit Logs</h2>
        <p className="text-sm text-zinc-400">Manage local teams (/api/teams), owner/admin/editor/viewer roles, and SQLite audit logs.</p>
        {status ? <p className="mt-2 text-xs font-mono text-lime-300">{status}</p> : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <input value={teamName} onChange={(e) => setTeamName(e.target.value)} placeholder="New team name" className="rounded-xl bg-[#111114] border border-white/10 px-3 py-2 text-sm text-white" />
        <button type="button" onClick={onCreateTeam} className="inline-flex items-center gap-1.5 rounded-xl bg-white text-black px-4 py-2 text-xs font-semibold hover:bg-zinc-200">
          <Plus className="w-3.5 h-3.5" /> Create team
        </button>
      </div>

      {teams.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTeamId(t.id)}
              className={'px-3.5 py-1.5 rounded-full text-xs font-medium border ' + (activeTeamId === t.id ? 'bg-white text-black border-white' : 'bg-[#111114] text-zinc-300 border-white/10')}
            >
              {t.name}
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-zinc-500">No teams yet — create one above.</p>
      )}

      {activeTeamId ? (
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-lime-400" /> Members &amp; Roles
            </h3>
            <div className="flex flex-wrap gap-2">
              <input value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} placeholder="editor@studio.local" className="flex-1 rounded-xl bg-black border border-white/10 px-3 py-2 text-xs text-white" />
              <select value={memberRole} onChange={(e) => setMemberRole(e.target.value as 'admin' | 'editor' | 'viewer')} className="rounded-xl bg-black border border-white/10 px-2.5 py-2 text-xs text-white">
                <option value="admin">admin</option>
                <option value="editor">editor</option>
                <option value="viewer">viewer</option>
              </select>
              <button type="button" onClick={onAddMember} className="rounded-xl bg-white text-black px-3.5 py-2 text-xs font-semibold">Add</button>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {members.map((m) => (
                <div key={m.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <p className="text-white">{m.email}</p>
                    <p className="text-zinc-500 font-mono">{m.role}</p>
                  </div>
                  {m.role !== 'owner' ? (
                    <button type="button" onClick={() => onRemoveMember(m.id)} className="text-rose-400 hover:text-rose-300">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#111114] p-5 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Shield className="w-4 h-4 text-lime-400" /> Audit Logs (/audit-logs)
            </h3>
            <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06] text-xs">
              {logs.length === 0 ? (
                <p className="text-zinc-500">No audit events recorded yet.</p>
              ) : (
                logs.map((l, idx) => (
                  <div key={l.id || String(idx)} className="py-2 space-y-0.5">
                    <p className="font-mono text-lime-300">{l.action}</p>
                    <p className="text-zinc-400">{l.actor || 'system'} {l.detail ? '· ' + l.detail : ''}</p>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
