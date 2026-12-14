export default function ShareLink({ text, label, mobile }: { text: string; label: string; mobile?: string | null }) {
  // Use the recipient picker for local numbers without a country code.
  const recipient = mobile && /^\+[1-9]\d{7,14}$/.test(mobile.trim()) ? mobile.trim().slice(1) : ''
  return <a className="btn-outline print:hidden" target="_blank" rel="noreferrer"
    href={'https://wa.me/' + recipient + '?text=' + encodeURIComponent(text)}>{label}</a>
}
