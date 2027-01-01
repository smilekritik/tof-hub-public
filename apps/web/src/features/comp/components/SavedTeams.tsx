'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, IconButton } from '@tof-hub/ui';
import type { Locale } from '@tof-hub/i18n';
import { localeText } from '@/lib/i18n/text';
import { getCompStrings } from '../copy';
import { listTeams, openTeam, snapshotTeam, teamKey, writeTeam, type SavedTeam } from '../saved-teams';
import type { SquadState } from '../types';
import styles from './saved-teams.module.css';

interface Props {
  state: SquadState;
  locale: Locale;
  onLoad: (state: SquadState) => void;
  notify: (message: string) => void;
}

const paths = {
  open: 'M4 12h16m-7-7 7 7-7 7',
  save: 'M12 5v14M5 12h14',
  edit: 'm15 5 4 4M4 20l5-1L21 7a3 3 0 0 0-4-4L5 15z',
  update: 'M20 5v6h-6M20 11a8 8 0 1 0-2 7',
  delete: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  done: 'm4 12 5 5L20 6',
  cancel: 'M6 6l12 12M6 18 18 6',
};

function icon(name: keyof typeof paths) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function SavedTeams({ state, locale, onLoad, notify }: Props) {
  const t = localeText(locale);
  const strings = getCompStrings(locale);
  const [teams, setTeams] = useState<SavedTeam[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<SavedTeam | null>(null);
  const [confirm, setConfirm] = useState<{ action: 'update' | 'delete' | 'open'; team: SavedTeam } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let current = true;
    const refresh = () => {
      listTeams().then(rows => {
        if (current) setTeams(rows);
      }).catch(() => { if (current) setError(true); });
    };
    refresh();
    window.addEventListener('focus', refresh);
    return () => { current = false; window.removeEventListener('focus', refresh); };
  }, []);

  const existing = teams.find(row => teamKey(row.name) === teamKey(name));
  const duplicate = editing && existing && teamKey(editing.name) !== teamKey(existing.name);
  const save = editing ? t('Rename', 'Переименовать') : t('Save build', 'Сохранить состав');
  const cancel = t('Cancel', 'Отмена');
  const actions = {
    update: t('Overwrite', 'Перезаписать'),
    delete: t('Delete', 'Удалить'),
    open: t('Open', 'Открыть'),
  };

  function reset() {
    setEditing(null);
    setName('');
    setError(false);
  }

  async function apply(action: 'save' | 'open' | 'update' | 'delete', team: SavedTeam | null) {
    setBusy(true);
    try {
      if (action === 'open' && team) {
        onLoad(await openTeam(team));
      } else {
        const next = action === 'delete' ? null
          : action === 'save' && team ? { ...team, name: name.trim(), updated: Date.now() }
          : snapshotTeam(team?.name ?? name, state);
        await writeTeam(team, next);
        setTeams(await listTeams());
        if (next) notify(t('Saved', 'Сохранено') + ' · ' + next.name);
      }
      reset();
    } catch {
      setError(true);
    } finally {
      setConfirm(null);
      setBusy(false);
    }
  }

  return (
    <section className={styles.library} aria-label={t('My builds', 'Мои составы')} aria-busy={busy}>
      <header>
        <h2>{t('My builds', 'Мои составы')}</h2>
        <span>{teams.length}</span>
      </header>
      <p>{t('Only in this browser', 'Только в этом браузере')}</p>
      <form onSubmit={event => {
        event.preventDefault();
        if (busy || duplicate || !name.trim()) return;
        if (!editing && existing) setConfirm({ action: 'update', team: existing });
        else void apply('save', editing);
      }}>
        <input ref={input} value={name} onChange={event => setName(event.target.value)}
          aria-label={t('Team name', 'Название состава')} placeholder={t('Team name', 'Название состава')}
          disabled={busy} maxLength={64} onKeyDown={event => { if (event.key === 'Escape') reset(); }} />
        <IconButton type="submit" className={styles.save} aria-label={save} data-hint={save}
          disabled={!name.trim() || Boolean(duplicate) || busy}>
          {icon(editing ? 'done' : 'save')}
        </IconButton>
        {editing && <IconButton variant="ghost" aria-label={cancel} data-hint={cancel} onClick={reset} disabled={busy}>
          {icon('cancel')}
        </IconButton>}
      </form>
      {duplicate && <p role="alert">{t('This name is taken', 'Название уже занято')}</p>}
      {error && <p role="alert">{t('Browser storage is unavailable.', 'Хранилище браузера недоступно.')}</p>}
      {teams.length > 0 && <ul>
        {teams.map(team => {
          const { server, mode } = team.state;
          return <li key={teamKey(team.name)}>
            <button type="button" className={styles.open} data-hint={actions.open + ' · ' + team.name}
              aria-label={actions.open + ' · ' + team.name} disabled={busy}
              onClick={() => setConfirm({ action: 'open', team })}>
              <span className={styles.teamLabel}>
                <b>{team.name}</b>
                <small>{server === 'mmo' ? strings.serverMmo : strings.serverStandard} · {mode === 8 ? strings.mode8 : strings.mode4}</small>
              </span>
              <span className={styles.openIcon}>{icon('open')}</span>
            </button>
            <IconButton variant="ghost" size="sm" data-hint={t('Rename', 'Переименовать')} disabled={busy}
              aria-label={t('Rename', 'Переименовать') + ' · ' + team.name}
              onClick={() => {
                setEditing(team);
                setName(team.name);
                input.current?.focus();
                input.current?.select();
              }}>{icon('edit')}</IconButton>
            {(['update', 'delete'] as const).map(action => (
              <IconButton key={action} variant="ghost" size="sm" data-hint={actions[action]} disabled={busy}
                aria-label={actions[action] + ' · ' + team.name}
                onClick={() => setConfirm({ action, team })}>{icon(action)}</IconButton>
            ))}
          </li>;
        })}
      </ul>}
      {confirm && createPortal(<Dialog isOpen compact type={confirm.action === 'delete' ? 'danger' : 'info'}
        title={actions[confirm.action] + ' «' + confirm.team.name + '»?'}
        description={confirm.action === 'open' ? t('This will replace the current team.', 'Текущий состав будет заменён.')
          : confirm.action === 'update' ? t('Replace this save with the current team?', 'Заменить это сохранение текущим составом?') : undefined}
        confirmLabel={actions[confirm.action]} cancelLabel={cancel} isLoading={busy}
        onClose={() => setConfirm(null)} onConfirm={() => void apply(confirm.action, confirm.team)} />, document.body)}
    </section>
  );
}
