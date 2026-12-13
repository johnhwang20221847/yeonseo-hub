// 대표 이미지 준비: 긴 변 1600px 이하로 줄이고 WebP로 압축, 가장자리 색으로 카드 배경색 추천
function toBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// 이미지 테두리 픽셀의 평균색 (투명한 부분은 흰색으로 취급)
function edgeColor(ctx, width, height) {
  const strips = [
    ctx.getImageData(0, 0, width, 1).data,
    ctx.getImageData(0, height - 1, width, 1).data,
    ctx.getImageData(0, 0, 1, height).data,
    ctx.getImageData(width - 1, 0, 1, height).data,
  ];
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (const data of strips) {
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      r += data[i] * a + 255 * (1 - a);
      g += data[i + 1] * a + 255 * (1 - a);
      b += data[i + 2] * a + 255 * (1 - a);
      n += 1;
    }
  }
  const hex = (v) => Math.round(v / n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export async function prepareImage(file, { maxSide = 1600 } = {}) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const thumbBg = edgeColor(ctx, width, height);
  let blob = await toBlob(canvas, 'image/webp', 0.86);
  if (!blob || blob.type !== 'image/webp') {
    // WebP로 저장하지 못하는 브라우저는 JPG로 (투명한 부분은 배경색으로 채움)
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = thumbBg;
    ctx.fillRect(0, 0, width, height);
    blob = await toBlob(canvas, 'image/jpeg', 0.88);
  }
  if (!blob) throw new Error('이미지를 변환하지 못했어요.');

  const aspect = width / height;
  return {
    name: file.name,
    data: await blobToBase64(blob),
    mediaType: blob.type,
    width,
    height,
    bytes: blob.size,
    thumbBg,
    // 카드(4:3)와 비율이 비슷하면 꽉 채우고, 정사각형·세로형이면 전체가 보이게
    suggestedFit: aspect >= 1.15 && aspect <= 2 ? 'cover' : 'contain',
    previewUrl: URL.createObjectURL(blob),
  };
}
