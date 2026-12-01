import logo from '../assets/xokbil-studio-logo.webp'

export function WorkshopLogo({ decorative = false }: { decorative?: boolean }) {
  return <span className="workshop-logo">
    <img src={logo} width={1200} height={670} alt={decorative ? '' : 'Xokbil Studio'} />
  </span>
}
