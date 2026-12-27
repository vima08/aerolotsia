import { cloudArt } from './art.ts'

/** The sky with slowly drifting clouds. Purely decorative. */
export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      {cloudArt.map((file, index) => (
        <img key={file} className={`cloud cloud-${index + 1}`} src={file} alt="" />
      ))}
    </div>
  )
}
