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
      const firstId = list[0]?.id;
      if (firstId && !activeTeamId) setActiveTeamId(firstId);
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
      setStatus('Team workspace created');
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
      setStatus('Member invited');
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
      <div className="mx-auto max-w-3xl rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 text-sm text-amber-200 space-y-2">
        <p className="font-semibold">Local CLIPPER backend offline</p>
        <p className="text-xs text-amber-200/80">
          Start <code>python -m clipper.serve</code> to manage Team Workspaces, role-based access, and audit logs.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      <div>
        <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
          <Users className="h-5 w-5 text-violet-400" /> Team Workspaces
        </h2>
        <p className="mt-1 text-sm text-zinc-400">
          Organize shared workspaces with owner, admin, editor, and viewer permissions plus full activity audit logs.
        </p>
        {status ? <p className="mt-2 font-mono text-[11px] text-orange-300">{status}</p> : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={teamName}
          onChange={(e) => setTeamName(e.target.value)}
          placeholder="New workspace name…"
          className="rounded-xl border border-white/10 bg-[#111115] px-3.5 py-2 text-sm text-white outline-none focus:border-violet-500/60"
        />
        <button
          type="button"
          onClick={() => void onCreateTeam()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
        >
          <Plus className="h-3.5 w-3.5" /> Create Workspace
        </button>
      </div>

      {teams.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTeamId(t.id)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeTeamId === t.id
                  ? 'border-violet-400/60 bg-violet-500/20 text-white'
                  : 'border-white/[0.08] bg-[#111115] text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.name}
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/12 bg-[#111115]/60 py-10 text-center text-xs text-zinc-500">
          No team workspaces yet — create one above to invite collaborators.
        </div>
      )}

      {activeTeamId ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-white/[0.08] bg-[#111115] p-5 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Users className="h-4 w-4 text-orange-400" /> Members &amp; Roles
            </h3>
            <div className="flex flex-wrap gap-2">
              <input
                value={memberEmail}
                onChange={(e) => setMemberEmail(e.target.value)}
                placeholder="editor@studio.local"
                className="flex-1 rounded-xl border border-white/10 bg-black/60 px-3 py-2 text-xs text-white"
              />
              <select
                value={memberRole}
                onChange={(e) => setMemberRole(e.target.value as 'admin' | 'editor' | 'viewer')}
                className="rounded-xl border border-white/10 bg-black/60 px-2.5 py-2 text-xs text-white"
              >
                <option value="admin">admin</option>
                <option value="editor">editor</option>
                <option value="viewer">viewer</option>
              </select>
              <button
                type="button"
                onClick={() => void onAddMember()}
                className="rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200"
              >
                Add
              </button>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {members.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-white">{m.email}</p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="inline-block rounded-full bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] text-violet-200">
                        {m.role}
                      </span>
                      {m.status === 'pending' ? (
                        <span className="inline-block rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-200">
                          pending
                        </span>
                      ) : null}
                    </div>
                  </div>
                  {m.role !== 'owner' ? (
                    <button
                      type="button"
                      onClick={() => void onRemoveMember(m.id)}
                      className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/10"
                      aria-label="Remove member"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-white/[0.08] bg-[#111115] p-5 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Shield className="h-4 w-4 text-orange-400" /> Activity Audit Log
            </h3>
            <div className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto text-xs">
              {logs.length === 0 ? (
                <p className="py-6 text-center text-zinc-500">No audit events recorded yet.</p>
              ) : (
                logs.map((l, idx) => (
                  <div key={l.id || String(idx)} className="space-y-0.5 py-2.5">
                    <p className="font-mono text-orange-300">{l.action}</p>
                    <p className="text-zinc-400">
                      {l.actor || 'system'} {l.detail ? `· ${l.detail}` : ''}
                    </p>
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
