import { useEffect, useState, type FormEvent } from 'react';

import logoUrl from '../assets/logo.svg';
import { useAuth } from '../auth';
import { cleanTotpCode } from '../mfa';
import { supabase } from '../supabase';

/** Tela que pede o código de 6 dígitos de quem já tem autenticador cadastrado. */
export function MfaChallenge() {
  const { refreshMfa, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanTotpCode(code);
    if (!clean) return setError('Digite os 6 números que aparecem no aplicativo autenticador.');
    setBusy(true);
    setError(null);
    const factors = await supabase.auth.mfa.listFactors();
    const factor = factors.data?.totp[0];
    if (!factor) {
      setBusy(false);
      return setError('Nenhum autenticador encontrado nesta conta.');
    }
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: clean });
    setBusy(false);
    if (err) return setError('Código incorreto ou expirado. Confira o horário do celular e tente de novo.');
    await refreshMfa();
  }

  return (
    <div className="center">
      <form className="card narrow" onSubmit={submit}>
        <img className="logo large" src={logoUrl} alt="Diário da Lancheira" />
        <h1>Verificação em duas etapas</h1>
        <p className="muted">Abra o aplicativo autenticador no celular e digite o código do Diário da Lancheira.</p>
        <label>
          Código
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            required
          />
        </label>
        {error ? <p className="error">{error}</p> : null}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Conferindo…' : 'Confirmar'}
        </button>
        <button type="button" className="btn ghost" onClick={signOut}>
          Sair
        </button>
      </form>
    </div>
  );
}

/** Cadastro do autenticador (Google Authenticator, Microsoft Authenticator, 1Password etc.). */
export function MfaEnroll({ required = false, onDone }: { required?: boolean; onDone?: () => void }) {
  const { refreshMfa, signOut } = useAuth();
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    setError(null);
    // Cadastros começados e não confirmados atrapalham um novo: remove antes.
    const list = await supabase.auth.mfa.listFactors();
    for (const f of list.data?.all ?? []) {
      if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error: err } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Painel ${new Date().toISOString().slice(0, 10)}`,
    });
    setBusy(false);
    if (err || !data) return setError('Não foi possível começar o cadastro. Tente novamente.');
    setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!factor) return;
    const clean = cleanTotpCode(code);
    if (!clean) return setError('Digite os 6 números que aparecem no aplicativo autenticador.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: clean });
    setBusy(false);
    if (err) return setError('Código incorreto ou expirado. Confira o horário do celular e tente de novo.');
    await refreshMfa();
    onDone?.();
  }

  const body = (
    <>
      <h1>Verificação em duas etapas</h1>
      {required ? (
        <p className="notice">
          A administração exige verificação em duas etapas para a equipe. Cadastre um aplicativo autenticador para
          continuar.
        </p>
      ) : null}
      <p className="muted">
        Instale um aplicativo autenticador no celular (por exemplo, Google Authenticator ou Microsoft Authenticator).
        Depois, a cada entrada no painel, ele mostra um código de 6 números.
      </p>
      {!factor ? (
        <button className="btn primary" onClick={start} disabled={busy}>
          {busy ? 'Preparando…' : 'Cadastrar autenticador'}
        </button>
      ) : (
        <form onSubmit={confirm} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p>1. No aplicativo, toque em adicionar e leia este QR code:</p>
          <img src={factor.qr} alt="QR code do autenticador" width={200} height={200} style={{ alignSelf: 'center' }} />
          <p className="muted small">
            Não consegue ler? Digite esta chave no aplicativo: <code>{factor.secret}</code>
          </p>
          <label>
            2. Digite o código de 6 números que apareceu
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </label>
          <button className="btn primary" disabled={busy}>
            {busy ? 'Conferindo…' : 'Confirmar'}
          </button>
        </form>
      )}
      {error ? <p className="error">{error}</p> : null}
    </>
  );

  if (!required) return <div className="card">{body}</div>;
  return (
    <div className="center">
      <div className="card narrow">
        <img className="logo large" src={logoUrl} alt="Diário da Lancheira" />
        {body}
        <button type="button" className="btn ghost" onClick={signOut}>
          Sair
        </button>
      </div>
    </div>
  );
}

/** Página "Minha segurança": situação do autenticador da própria conta. */
export function SecurityPage() {
  const { aal, mfaRequired, refreshMfa, isAdmin } = useAuth();
  const [factors, setFactors] = useState<{ id: string; friendly_name?: string; created_at: string }[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors(data?.totp ?? []);
  }
  useEffect(() => {
    void load();
  }, []);

  async function remove(id: string) {
    if (mfaRequired && !confirm('A verificação em duas etapas é exigida. Sem autenticador você perde o acesso ao painel. Remover mesmo assim?')) return;
    const { error } = await supabase.auth.mfa.unenroll({ factorId: id });
    setMessage(error ? 'Não foi possível remover. Entre de novo com o código e tente outra vez.' : 'Autenticador removido.');
    await refreshMfa();
    await load();
  }

  return (
    <section>
      <h1>Minha segurança</h1>
      <div className="card">
        <p>
          Situação desta sessão:{' '}
          <strong>{aal.current === 'aal2' ? 'confirmada com o código do autenticador' : 'só com senha'}</strong>.
        </p>
        <p className="muted small">
          Verificação em duas etapas para a equipe: <strong>{mfaRequired ? 'exigida' : 'não exigida'}</strong>.
          {isAdmin ? ' Para exigir, ligue “Exigir verificação em duas etapas da equipe” em Configurações › Segurança, depois de cadastrar o seu autenticador.' : ''}
        </p>
        {message ? <p className="notice">{message}</p> : null}
      </div>
      {factors === null ? (
        <p className="muted">Carregando…</p>
      ) : factors.length ? (
        <div className="card">
          <h2>Autenticador cadastrado</h2>
          {factors.map((f) => (
            <div key={f.id} className="card row" style={{ justifyContent: 'space-between', margin: 0 }}>
              <span>
                {f.friendly_name || 'Autenticador'}{' '}
                <span className="muted small">desde {new Date(f.created_at).toLocaleDateString('pt-BR')}</span>
              </span>
              <button className="btn danger" onClick={() => void remove(f.id)}>
                Remover
              </button>
            </div>
          ))}
        </div>
      ) : (
        <MfaEnroll onDone={() => void load()} />
      )}
    </section>
  );
}
