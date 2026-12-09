/**
 * Utilitaire de compression d'images côté client via Canvas
 * Optimisé pour réduire les quotas de bande passante et le stockage Base64.
 * Accepte soit des paramètres positionnels (file, maxWidth, maxHeight, quality)
 * soit un objet d'options (file, { maxWidth, maxHeight, quality }).
 */

export const compressImageFile = (file, maxWidthOrOpts = 800, maxHeightArg = 1000, qualityArg = 0.7) => {
  let maxWidth = 800;
  let maxHeight = 1000;
  let quality = 0.7;

  if (maxWidthOrOpts && typeof maxWidthOrOpts === 'object') {
    maxWidth = Number(maxWidthOrOpts.maxWidth) || 800;
    maxHeight = Number(maxWidthOrOpts.maxHeight) || 1000;
    quality = Number(maxWidthOrOpts.quality) || 0.7;
  } else {
    maxWidth = Number(maxWidthOrOpts) || 800;
    maxHeight = Number(maxHeightArg) || 1000;
    quality = Number(qualityArg) || 0.7;
  }

  return new Promise((resolve) => {
    if (!file || !file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;

          if (width > height) {
            if (width > maxWidth) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            }
          } else if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        } catch (err) {
          console.warn('Fallback lecture Base64:', err);
          resolve(event.target.result);
        }
      };
      img.onerror = () => resolve(null);
      img.src = event.target.result;
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
};
