'use client'

/** Text field of the account screens (same look as the existing login/profile fields). */
export function AccountField({
  label,
  type = 'text',
  value,
  onChange,
  required,
  autoComplete,
  name,
}: {
  label: string
  type?: string
  value: string
  onChange: (v: string) => void
  required?: boolean
  autoComplete?: string
  name?: string
}) {
  return (
    <label className="block space-y-1.5">
      <span className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.15em] uppercase">
        {label}{required && <span className="text-accent ml-1">*</span>}
      </span>
      <input
        type={type}
        name={name}
        value={value}
        onChange={e => onChange(e.target.value)}
        required={required}
        autoComplete={autoComplete}
        className="w-full bg-transparent border border-white/15 px-4 py-3 text-sm text-white placeholder:text-white/20 focus:border-accent focus:outline-none transition-colors"
      />
    </label>
  )
}

/** Error / confirmation boxes of the account screens (same classes as the existing ones). */
export function AccountAlert({ text }: { text: string }) {
  return (
    <div role="alert" className="mb-6 border border-red-500/30 bg-red-500/5 px-5 py-4">
      <p className="font-[var(--font-mono)] text-xs text-red-300">{text}</p>
    </div>
  )
}

export function AccountNotice({ text }: { text: string }) {
  return (
    <div role="status" className="mb-6 border border-accent/30 bg-accent/5 px-5 py-4">
      <p className="font-[var(--font-mono)] text-xs text-accent">{text}</p>
    </div>
  )
}

/** Small heading block used on every account screen ("HYDRA ARMS / Konto" + title). */
export function AccountHeading({ title }: { title: string }) {
  return (
    <div className="mb-10">
      <p className="font-[var(--font-mono)] text-[10px] text-text-dim tracking-[0.3em] uppercase mb-3">
        HYDRA ARMS / Konto
      </p>
      <h1 className="text-2xl font-bold text-white tracking-tight">{title}</h1>
    </div>
  )
}

export const submitClass =
  'w-full py-4 bg-accent text-black font-[var(--font-mono)] text-xs tracking-[0.2em] uppercase hover:bg-accent/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed'

export const smallLinkClass =
  'font-[var(--font-mono)] text-[10px] text-text-dim hover:text-accent transition-colors tracking-wider'
