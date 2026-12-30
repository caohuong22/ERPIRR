/**
 * Đóng dấu thời gian / GPS lên ảnh chụp hiện trường (chạy hoàn toàn trên trình duyệt).
 * Trả lại File gốc nếu không phải ảnh hoặc trình duyệt không hỗ trợ canvas.
 */
export async function watermarkImageFile(file: File, lines: string[]): Promise<File> {
  if (!file.type.startsWith("image/") || lines.length === 0) return file;
  if (typeof document === "undefined") return file;

  try {
    const bitmap = await loadImageBitmap(file);
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    ctx.drawImage(bitmap, 0, 0, width, height);

    const fontSize = Math.max(16, Math.round(width / 36));
    const padding = Math.round(fontSize * 0.6);
    const lineHeight = Math.round(fontSize * 1.35);
    const barHeight = padding * 2 + lineHeight * lines.length;

    ctx.fillStyle = "rgba(15, 23, 42, 0.64)";
    ctx.fillRect(0, height - barHeight, width, barHeight);
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "top";
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Arial, sans-serif`;

    lines.forEach((line, index) => {
      ctx.fillText(
        line,
        padding,
        height - barHeight + padding + index * lineHeight,
        width - padding * 2
      );
    });

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), "image/jpeg", 0.86)
    );
    if (!blob) return file;

    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    return new File([blob], `${baseName}-watermark.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

async function loadImageBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // fallback bên dưới
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Không đọc được ảnh"));
      img.src = url;
    });
  } finally {
    // Thu hồi URL sau khi ảnh đã được vẽ xong (an toàn khi gọi sau khi load)
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/** Lấy GPS một lần với timeout ngắn, trả null nếu bị từ chối / hết thời gian. */
export function getGpsOnce(timeoutMs = 3000): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: { lat: number; lng: number } | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs + 500);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        clearTimeout(timer);
        finish({ lat: position.coords.latitude, lng: position.coords.longitude });
      },
      () => {
        clearTimeout(timer);
        finish(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}
