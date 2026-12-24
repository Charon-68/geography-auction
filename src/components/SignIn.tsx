import { useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { AtlasButton, AtlasSegmented } from './AtlasControls';

type Mode = 'in' | 'new';

const BODY = 'text-sm text-[#434B3E] dark:text-[#B8B09E]';
const LINK = 'text-sm font-semibold text-[#1E4D6B] underline underline-offset-4 disabled:opacity-60 dark:text-[#7AB8DC]';

function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-xs font-semibold text-[#1F2922] dark:text-[#EAE3D2]">
      {label}
      <input
        required
        {...input}
        className="mt-1.5 h-11 w-full rounded-lg border-[1.5px] border-[#BFA988] bg-[#FAF4E6] px-3.5 text-base font-semibold text-[#1F2922] focus:border-[#1F2922] focus:outline-none dark:border-[#39485A] dark:bg-[#0E141B] dark:text-[#EAE3D2] dark:focus:border-[#D9A744]"
      />
    </label>
  );
}

/** Next to the button that was pressed, and it moves, so nobody presses again without seeing it. */
export const AuthError = ({ text }: { text: string | null }) =>
  text && (
    <p role="alert" className="atlas-stamp-shake rounded-lg border border-[#B84A35]/40 bg-[#B84A35]/10 px-3.5 py-2.5 text-sm font-semibold text-[#A03D2A] dark:text-[#E5836B]">
      {text}
    </p>
  );

/** Google or email, for a player who is not signed in with a confirmed address. */
export function SignIn() {
  const { unconfirmed, authBusy, authError, signInWithGoogle, signInWithEmail, createAccount, sendPasswordReset, clearAuthError } = useAuth();
  const [mode, setMode] = useState<Mode>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetSentTo, setResetSentTo] = useState<string | null>(null);

  if (unconfirmed) return <ConfirmEmail />;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setResetSentTo(null);
    void (mode === 'in' ? signInWithEmail(email, password) : createAccount(name, email, password));
  };

  const reset = async (field: HTMLInputElement) => {
    setResetSentTo(null);
    if (field.reportValidity() && (await sendPasswordReset(email))) setResetSentTo(email);
  };

  return (
    <>
      <p className={BODY}>
        You are playing as a <strong className="text-[#1F2922] dark:text-[#EAE3D2]">guest</strong>. Sign in to keep your matches on every device and
        join the leaderboards.
      </p>
      <AtlasButton variant="ocean" size="lg" disabled={authBusy} onClick={() => void signInWithGoogle()} className="mt-4 w-full">
        Continue with Google
      </AtlasButton>
      <div className="mt-5 pt-5 atlas-rule-t">
        <AtlasSegmented<Mode>
          value={mode}
          onChange={(next) => {
            clearAuthError();
            setResetSentTo(null);
            setMode(next);
          }}
          options={[
            { value: 'in', label: 'Sign in' },
            { value: 'new', label: 'New account' },
          ]}
        />
        <form onSubmit={submit} className="mt-4 space-y-3.5">
          {mode === 'new' && (
            <Field label="Name others will see" value={name} maxLength={40} pattern=".*\S.*" autoComplete="nickname" onChange={(e) => setName(e.target.value)} />
          )}
          <Field label="Email" id="sign-in-email" type="email" value={email} autoComplete="username" onChange={(e) => setEmail(e.target.value)} />
          <Field
            label={mode === 'new' ? 'Password (8 characters or more)' : 'Password'}
            type="password"
            value={password}
            minLength={mode === 'new' ? 8 : undefined}
            autoComplete={mode === 'new' ? 'new-password' : 'current-password'}
            onChange={(e) => setPassword(e.target.value)}
          />
          <AuthError text={authError} />
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-1">
            <AtlasButton type="submit" variant="forest" disabled={authBusy}>
              {authBusy ? 'One moment…' : mode === 'in' ? 'Sign in' : 'Create account'}
            </AtlasButton>
            {mode === 'in' && (
              <button type="button" disabled={authBusy} className={LINK} onClick={() => void reset(document.getElementById('sign-in-email') as HTMLInputElement)}>
                Forgot password?
              </button>
            )}
          </div>
          <p role="status" className={BODY}>
            {resetSentTo && `If ${resetSentTo} has an account, a link to set a new password is on its way. Check spam too.`}
          </p>
        </form>
      </div>
    </>
  );
}

function ConfirmEmail() {
  const { unconfirmed, authBusy, authError, sendConfirmation, checkConfirmation, signOutUser } = useAuth();
  const [note, setNote] = useState('');
  return (
    <>
      <h3 className="font-display text-lg font-bold text-[#1F2922] dark:text-[#EAE3D2]">Check your email</h3>
      <p className={`mt-1.5 ${BODY}`}>
        We sent a link to <strong className="break-all text-[#1F2922] dark:text-[#EAE3D2]">{unconfirmed?.email}</strong>. Open it, then come back here. Until
        then you play as a guest. It may be in your spam folder.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <AtlasButton
          variant="forest"
          onClick={async () => {
            setNote('');
            if (!(await checkConfirmation())) setNote('Not confirmed yet. Open the link in the email first.');
          }}
        >
          I opened the link
        </AtlasButton>
        <button
          type="button"
          disabled={authBusy}
          className={LINK}
          onClick={async () => {
            setNote('');
            if (await sendConfirmation()) setNote('Sent again.');
          }}
        >
          Send it again
        </button>
        <button type="button" disabled={authBusy} className={LINK} onClick={() => void signOutUser()}>
          Use another account
        </button>
      </div>
      <p role="status" className={`mt-3 ${BODY}`}>{note}</p>
      <AuthError text={authError} />
    </>
  );
}
