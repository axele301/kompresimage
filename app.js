(() => {
  const els = {
    dropzone: document.getElementById('dropzone'),
    fileInput: document.getElementById('fileInput'),
    width: document.getElementById('widthInput'),
    height: document.getElementById('heightInput'),
    keepRatio: document.getElementById('keepRatio'),
    format: document.getElementById('formatSelect'),
    quality: document.getElementById('qualityRange'),
    targetSizeKB: document.getElementById('targetSizeKB'),
    compressBtn: document.getElementById('compressBtn'),
    downloadBtn: document.getElementById('downloadBtn'),
    originalPreview: document.getElementById('originalPreview'),
    compressedPreview: document.getElementById('compressedPreview'),
    originalMeta: document.getElementById('originalMeta'),
    compressedMeta: document.getElementById('compressedMeta'),
    status: document.getElementById('status'),
  };

  /** @type {File|null} */
  let currentFile = null;
  let originalInfo = { width: 0, height: 0, size: 0, type: '' };
  let compressedBlob = null;
  let compressedName = '';

  // Helpers
  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const sizes = ['B', 'KB', 'MB', 'GB'];
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 2)} ${sizes[i]}`;
  };

  const readImage = (file) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    const reader = new FileReader();
    reader.onload = () => {
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const getOutputMime = (selected) => {
    // Guard: PNG is lossless; quality slider not used
    if (selected === 'image/png') return 'image/png';
    if (selected === 'image/webp') return 'image/webp';
    return 'image/jpeg';
  };

  const drawToCanvas = (img, targetW, targetH, mime) => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(targetW));
    canvas.height = Math.max(1, Math.round(targetH));
    const ctx = canvas.getContext('2d', { alpha: mime !== 'image/jpeg' });
    if (!ctx) throw new Error('Canvas context tidak tersedia');

    // For JPEG (no alpha), paint background white to avoid black transparency
    if (mime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  };

  const canvasToBlob = (canvas, mime, quality) => new Promise((resolve, reject) => {
    // quality only applies to lossy formats
    const q = (mime === 'image/png') ? undefined : (quality ?? 0.8);
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('Gagal membuat Blob'));
      resolve(blob);
    }, mime, q);
  });

  const binarySearchQuality = async (canvas, mime, targetBytes, initialQ = 0.8) => {
    let lo = 0.1, hi = 1.0, best = null, bestQ = initialQ;
    // For PNG (lossless), just export once
    if (mime === 'image/png') {
      const b = await canvasToBlob(canvas, mime);
      return { blob: b, quality: undefined };
    }
    for (let i = 0; i < 12; i++) {
      const mid = i === 0 ? initialQ : (lo + hi) / 2;
      const blob = await canvasToBlob(canvas, mime, mid);
      if (!best || Math.abs(blob.size - targetBytes) < Math.abs(best.size - targetBytes)) {
        best = blob; bestQ = mid;
      }
      if (blob.size > targetBytes) {
        // too big -> lower quality
        hi = mid;
      } else {
        // too small -> increase quality
        lo = mid;
      }
      // tolerance: within 5%
      if (Math.abs(blob.size - targetBytes) / targetBytes < 0.05) {
        return { blob, quality: mid };
      }
    }
    return { blob: best, quality: bestQ };
  };

  const updateStatus = (msg, type = 'info') => {
    els.status.textContent = msg || '';
    els.status.className = 'text-xs mt-1 ' + (type === 'error' ? 'text-rose-300' : 'text-slate-400');
  };

  const updateOriginalMeta = (file, img) => {
    originalInfo = { width: img.naturalWidth, height: img.naturalHeight, size: file.size, type: file.type };
    els.originalMeta.innerHTML = `Dimensi: ${img.naturalWidth} × ${img.naturalHeight}<br/>Ukuran: ${formatBytes(file.size)}<br/>Tipe: ${file.type || 'n/a'}`;
  };

  const updateCompressedMeta = (blob, w, h, quality) => {
    const ratio = (1 - (blob.size / originalInfo.size)) * 100;
    const qLabel = (quality && typeof quality === 'number') ? `Kualitas ~ ${Math.round(quality * 100)}%` : 'Kualitas otomatis';
    els.compressedMeta.innerHTML = `Dimensi: ${w} × ${h}<br/>Ukuran: ${formatBytes(blob.size)} (${ratio > 0 ? '-' : ''}${Math.abs(ratio).toFixed(1)}%)<br/>Tipe: ${blob.type}<br/>${qLabel}`;
  };

  const handleFile = async (file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      updateStatus('Mohon pilih berkas gambar yang valid.', 'error');
      return;
    }
    updateStatus('Memuat gambar…');
    try {
      currentFile = file;
      els.originalPreview.src = '';
      els.compressedPreview.src = '';
      els.downloadBtn.disabled = true;
      compressedBlob = null;

      const img = await readImage(file);
      els.originalPreview.src = img.src;
      updateOriginalMeta(file, img);
      updateStatus('Siap untuk dikompres.');

      // Pre-fill width/height if empty
      if (!els.width.value) els.width.value = img.naturalWidth;
      if (!els.height.value) els.height.value = img.naturalHeight;
    } catch (e) {
      console.error(e);
      updateStatus('Gagal memuat gambar.', 'error');
    }
  };

  // Events: dropzone
  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    handleFile(file);
  });

  ['dragenter','dragover'].forEach(ev => {
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault(); e.stopPropagation();
      els.dropzone.classList.add('border-primary-400');
    });
  });
  ;['dragleave','drop'].forEach(ev => {
    els.dropzone.addEventListener(ev, (e) => {
      e.preventDefault(); e.stopPropagation();
      els.dropzone.classList.remove('border-primary-400');
    });
  });
  els.dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const file = dt && dt.files && dt.files[0];
    handleFile(file);
  });

  // Keep ratio behavior
  const syncDimensions = (changed) => {
    if (!els.keepRatio.checked) return;
    const w = parseInt(els.width.value, 10);
    const h = parseInt(els.height.value, 10);
    if (!(w > 0 && h > 0 && originalInfo.width > 0 && originalInfo.height > 0)) return;
    const ratio = originalInfo.width / originalInfo.height;
    if (changed === 'width') {
      els.height.value = Math.round(w / ratio);
    } else if (changed === 'height') {
      els.width.value = Math.round(h * ratio);
    }
  };
  els.width.addEventListener('input', () => syncDimensions('width'));
  els.height.addEventListener('input', () => syncDimensions('height'));

  // Compress button
  els.compressBtn.addEventListener('click', async () => {
    if (!currentFile) return updateStatus('Pilih gambar dulu.', 'error');
    try {
      updateStatus('Memproses… mungkin butuh beberapa detik.');
      const img = await readImage(currentFile);
      const outMime = getOutputMime(els.format.value);

      // Determine target dimensions
      let targetW = parseInt(els.width.value, 10) || img.naturalWidth;
      let targetH = parseInt(els.height.value, 10) || img.naturalHeight;
      if (els.keepRatio.checked) {
        const ratio = img.naturalWidth / img.naturalHeight;
        if (targetW && !targetH) targetH = Math.round(targetW / ratio);
        if (targetH && !targetW) targetW = Math.round(targetH * ratio);
      }
      targetW = Math.max(1, Math.min(targetW, 10000));
      targetH = Math.max(1, Math.min(targetH, 10000));

      const canvas = drawToCanvas(img, targetW, targetH, outMime);

      const targetKB = parseInt(els.targetSizeKB.value, 10);
      let outBlob, usedQuality;
      if (targetKB && Number.isFinite(targetKB) && targetKB > 0) {
        const { blob, quality } = await binarySearchQuality(canvas, outMime, targetKB * 1024, parseFloat(els.quality.value));
        outBlob = blob; usedQuality = quality;
      } else {
        outBlob = await canvasToBlob(canvas, outMime, parseFloat(els.quality.value));
        usedQuality = parseFloat(els.quality.value);
      }

      compressedBlob = outBlob;
      const ext = outMime.split('/')[1] || 'img';
      const base = (currentFile.name.replace(/\.[^.]+$/, '') || 'image');
      compressedName = `${base}-compressed.${ext}`;

      // Preview
      const objURL = URL.createObjectURL(outBlob);
      els.compressedPreview.src = objURL;
      updateCompressedMeta(outBlob, targetW, targetH, usedQuality);
      els.downloadBtn.disabled = false;
      updateStatus('Selesai. Anda bisa mengunduh hasilnya.');
    } catch (e) {
      console.error(e);
      updateStatus('Terjadi kesalahan saat kompresi.', 'error');
    }
  });

  // Download
  els.downloadBtn.addEventListener('click', () => {
    if (!compressedBlob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(compressedBlob);
    a.download = compressedName || 'compressed-image';
    document.body.appendChild(a);
    a.click();
    a.remove();
  });
})();

