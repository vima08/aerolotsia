import { COMPANY_NAMES } from '../shared/labels.ts'
import { shipArt } from './art.ts'

export function Ship({ color }: { color: number }) {
  return <img className="ship" src={shipArt(color)} width={512} height={256} alt={`Компания «${COMPANY_NAMES[color] ?? '?'}»`} />
}
