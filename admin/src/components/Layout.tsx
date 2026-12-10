import { useState, type FormEvent } from 'react';
import { NavLink, Outlet } from 'react-router';

import logoUrl from '../assets/logo.svg';
import { useAuth } from '../auth';
import { mfaGate } from '../mfa';
import { MfaChallenge, MfaEnroll } from './Mfa';
import { ENV_LABEL, supabase } from '../supabase';

export function Layout() {
  const { loading, session, canEditRecipes, canModerate, isAdmin, roles, signOut, aal, mfaRequired } = useAuth();

  if (loading) return <div className="center muted">Carregando…</div>;
  if (!session) return <LoginForm />;
  if (!canEditRecipes && !canModerate) {
    return (
      <div className="center">
        <div className="card narrow">
          <h1>Sem permissão</h1>
          <p className="muted">
            Esta conta não faz parte da equipe do Diário da Lancheira. O acesso ao painel é concedido somente por um
            administrador.
          </p>
          <button className="btn" onClick={signOut}>
            Sair
          </button>
        </div>
      </div>
    );
  }

  // Verificação em duas etapas: o banco só aceita os papéis em sessão aal2 quando exigida.
  const gate = mfaGate({ current: aal.current, next: aal.next, required: mfaRequired });
  if (gate === 'challenge') return <MfaChallenge />;
  if (gate === 'enroll') return <MfaEnroll required />;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <img className="logo" src={logoUrl} alt="Diário da Lancheira" />
          <span className="muted">Painel</span>
          {ENV_LABEL ? <span className="env">{ENV_LABEL}</span> : null}
        </div>
        <nav>
          {canEditRecipes ? (
            <>
              <NavLink to="/inicio">Início</NavLink>
              <NavLink to="/receitas">Receitas</NavLink>
              <NavLink to="/categorias">Categorias</NavLink>
              <NavLink to="/planejador">Planejador</NavLink>
            </>
          ) : null}
          {canModerate ? <NavLink to="/moderacao">Moderação</NavLink> : null}
          <NavLink to="/seguranca">Minha segurança</NavLink>
          {isAdmin ? (
            <>
              <NavLink to="/equipe">Equipe</NavLink>
              <NavLink to="/notificacoes">Notificações</NavLink>
              <NavLink to="/configuracoes">Configurações</NavLink>
              <NavLink to="/assinaturas">Assinaturas</NavLink>
              <NavLink to="/acessos">Acessos de teste</NavLink>
              <NavLink to="/auditoria">Auditoria</NavLink>
            </>
          ) : null}
        </nav>
        <div className="user">
          <span className="muted small">
            {session.user.email} · {roles.join(', ')}
          </span>
          <button className="btn ghost" onClick={signOut}>
            Sair
          </button>
        </div>
      </header>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (err) setError(err.code === 'invalid_credentials' ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar.');
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <img className="logo large" src={logoUrl} alt="Diário da Lancheira" />
        <h1>Painel da equipe</h1>
        {ENV_LABEL ? <p className="env">{ENV_LABEL}</p> : null}
        <label>
          E-mail
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Senha
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
