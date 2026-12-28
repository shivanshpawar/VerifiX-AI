import { Link } from 'react-router-dom'

export default function Brand() {
  return (
    <Link to="/" aria-label="VerifiX" className="inline-block shrink-0 text-2xl sm:text-3xl text-(--white)">
      Verifi<span className="logo">X</span>
    </Link>
  )
}
