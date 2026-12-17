import { ArrowUpRight, Check, KeyRound, Minus, Moon, Sun, UserRoundCheck } from 'lucide-react'
import { useId } from 'react'
import { useMe, type NayaAgent } from '../access.ts'
import { DAILY_URL } from '../api.ts'
import { Avatar, avatarTone, Badge, Button, CARD_ICON, CONTROL_ICON } from '../components/ny-ui/index.ts'
import { initialsOf } from '../design/shell-model.ts'
import { useTheme } from '../theme-context.ts'
import {
  ACCOUNT_NOTE, AGENTS_EMPTY, agentBadges, allowedText, capabilities, CHAT_NONE, CHAT_ROLES_LABEL, CHAT_ROLES_NONE, chatAgents, DAILY_AI_PATH,
  HERMES_OFF, leadLabel, MANAGE_LINK, MANAGE_NOTE, PAGE, PIC_LINKED, roleBadge, THEME_NOTE, THEME_OPTIONS, type Capability,
} from './settings/settings-model.ts'

// Pengaturan (every role; Fase 6B, NAYA_REDESIGN_RULES.md §5.6 + R-F6 #1, 2, 14–18): the theme, the signed-in
// account with what it may do, and the AI team registered in daily. Read-only apart from the theme: roles and
// agents are managed in daily. No extra request: everything comes from /api/me (MeContext).

const THEME_ICON = { light: Sun, dark: Moon } as const

function ThemeCard() {
  const { theme, setTheme } = useTheme()
  const titleId = useId()
  return <section className="ny-prefs-card" aria-labelledby={titleId}>
    <div className="ny-prefs-card-head">
      <h2 id={titleId} className="ny-prefs-title">Tampilan</h2>
    </div>
    <div className="ny-prefs-row">
      <div className="ny-prefs-row-text">
        <span className="ny-prefs-label" id={`${titleId}-theme`}>Tema</span>
        <span className="ny-hint">{THEME_NOTE}</span>
      </div>
      <div className="ny-segmented ny-prefs-segment" role="group" aria-labelledby={`${titleId}-theme`}>
        {THEME_OPTIONS.map(({ value, label }) => {
          const Icon = THEME_ICON[value]
          return <Button key={value} pressed={theme === value} icon={<Icon {...CONTROL_ICON}/>} onClick={() => setTheme(value)}>{label}</Button>
        })}
      </div>
    </div>
  </section>
}

function CapabilityList({ title, items }: { title: string; items: Capability[] }) {
  const titleId = useId()
  return <div className="ny-prefs-group">
    <h3 id={titleId} className="ny-prefs-subtitle">{title}</h3>
    <ul className="ny-prefs-caps" aria-labelledby={titleId}>
      {items.map((item) => <li key={item.key} className="ny-prefs-cap" data-allowed={item.allowed || undefined}>
        <span className="ny-prefs-cap-icon">{item.allowed ? <Check {...CARD_ICON}/> : <Minus {...CARD_ICON}/>}</span>
        <span className="ny-prefs-cap-text"><span className="ny-sr-only">{allowedText(item.allowed)}: </span>{item.label}</span>
      </li>)}
    </ul>
  </div>
}

function AccountCard() {
  const me = useMe()!
  const titleId = useId()
  const role = roleBadge(me.user.role)
  const lead = leadLabel(me.user.lead)
  const { actions, views } = capabilities(me.can)
  const chat = chatAgents(me)
  // The card is named "Akun & Hak Akses"; the person's name is its heading (h2), as in a profile header.
  return <section className="ny-prefs-card" aria-labelledby={`${titleId}-card ${titleId}`}>
    <div className="ny-prefs-card-head">
      <p id={`${titleId}-card`} className="ny-prefs-title">Akun & Hak Akses</p>
    </div>
    <div className="ny-prefs-profile">
      <Avatar initials={initialsOf(me.user.name)} tone={avatarTone(me.user.id || me.user.name)} size="md" aria-hidden="true"/>
      <div className="ny-prefs-profile-text">
        <div className="ny-prefs-profile-name">
          <h2 id={titleId} className="ny-prefs-name">{me.user.name}</h2>
          <Badge tone={role.tone}><span className="ny-sr-only">Peran: </span>{role.label}</Badge>
          {lead && <Badge tone="info">{lead}</Badge>}
          {me.user.employeeId && <Badge tone="success" subtle icon={<UserRoundCheck {...CARD_ICON}/>}>{PIC_LINKED}</Badge>}
        </div>
        <span className="ny-prefs-email">{me.user.email}</span>
      </div>
    </div>
    <p className="ny-prefs-note">{ACCOUNT_NOTE}</p>
    <div className="ny-prefs-groups">
      <CapabilityList title="Aksi" items={actions}/>
      <CapabilityList title="Akses Halaman" items={views}/>
    </div>
    <div className="ny-prefs-row ny-prefs-row--chat">
      <span className="ny-prefs-label">Chat dengan agent</span>
      {chat.length
        ? <ul className="ny-prefs-chips" aria-label="Agent yang bisa Anda ajak chat">{chat.map((agent) => <li key={agent.profile}><Badge className="ny-prefs-chip">{agent.name}</Badge></li>)}</ul>
        : <span className="ny-prefs-muted">{CHAT_NONE}</span>}
    </div>
  </section>
}

function AgentItem({ agent }: { agent: NayaAgent }) {
  return <li className="ny-prefs-agent">
    <div className="ny-prefs-agent-head">
      <h3 className="ny-prefs-agent-name">{agent.displayName}</h3>
      {agentBadges(agent).map((badge) => <Badge key={badge.label} tone={badge.tone} icon={badge.tone === 'warning' ? <KeyRound {...CARD_ICON}/> : undefined}>{badge.label}</Badge>)}
    </div>
    <span className="ny-prefs-agent-profile"><span className="ny-sr-only">Profil: </span>{agent.profile}</span>
    {agent.description && <p className="ny-prefs-agent-desc">{agent.description}</p>}
    <div className="ny-prefs-agent-roles">
      <span className="ny-prefs-muted">{CHAT_ROLES_LABEL}</span>
      {agent.chatRoles.length
        ? <ul className="ny-prefs-chips" aria-label={`${CHAT_ROLES_LABEL} (${agent.displayName})`}>{agent.chatRoles.map((role) => <li key={role}><Badge className="ny-prefs-chip">{role}</Badge></li>)}</ul>
        : <span className="ny-prefs-muted">{CHAT_ROLES_NONE}</span>}
    </div>
  </li>
}

function TeamCard() {
  const me = useMe()!
  const titleId = useId()
  return <section className="ny-prefs-card" aria-labelledby={titleId}>
    <div className="ny-prefs-card-head">
      <div className="ny-prefs-card-title">
        <h2 id={titleId} className="ny-prefs-title">Tim AI</h2>
        <span className="ny-hint">Agent terdaftar</span>
      </div>
      {me.hermes === false && <Badge tone="warning">{HERMES_OFF}</Badge>}
    </div>
    {me.agents.length === 0
      ? <p className="ny-prefs-empty">{AGENTS_EMPTY}</p>
      : <ul className="ny-prefs-agents">{me.agents.map((agent) => <AgentItem key={agent.profile} agent={agent}/>)}</ul>}
    {me.can.manageAgents && <div className="ny-prefs-manage">
      <span className="ny-hint">{MANAGE_NOTE}</span>
      <a className="ny-btn" href={`${DAILY_URL}${DAILY_AI_PATH}`} target="_blank" rel="noopener noreferrer">
        {MANAGE_LINK}<ArrowUpRight {...CONTROL_ICON}/><span className="ny-sr-only"> (buka di tab baru)</span>
      </a>
    </div>}
  </section>
}

export function Settings() {
  const me = useMe()
  if (!me) return null
  return <div className="ny-page ny-page--settings">
    <h1 className="ny-sr-only">{PAGE}</h1>
    <ThemeCard/>
    <AccountCard/>
    <TeamCard/>
  </div>
}
