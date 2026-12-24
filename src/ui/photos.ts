/** Shrinks a photo on the phone. Drawing it again also removes its hidden location data. */
export async function shrink(file: File, side = 1600): Promise<Blob> {
  const image = await createImageBitmap(file)
  const scale = Math.min(1, side / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.width * scale)
  canvas.height = Math.round(image.height * scale)
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  image.close()
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('empty photo'))), 'image/jpeg', 0.82))
}

export const dataUrl = (picture: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result as string)
    reader.onerror = () => fail(reader.error)
    reader.readAsDataURL(picture)
  })
