import logo from '../assets/xokbil-studio-logo.jpg'

export function WorkshopLogo({ decorative = false }: { decorative?: boolean }) {
  return <span className="workshop-logo">
    <img src={logo} width={2752} height={1536} alt={decorative ? '' : 'Xokbil Studio'} />
  </span>
}
