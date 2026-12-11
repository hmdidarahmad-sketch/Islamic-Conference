(() => {
  'use strict';

  // ---- Exact pixel box (full-resolution background: 2576 x 2575) ----
  // Detected from the original design: the black "upload here" panel.
  const BOX = { x: 142, y: 1642, w: 846, h: 847, r: 33 };
  const MAX_PHOTO_DIM = 4000; // cap very large camera photos for smooth performance

  const stage = document.getElementById('stage');
  const bgImg = document.getElementById('bgImg');
  const photoWindow = document.getElementById('photoWindow');
  const userPhoto = document.getElementById('userPhoto');
  const uploadPrompt = document.getElementById('uploadPrompt');
  const fileInput = document.getElementById('fileInput');
  const controls = document.getElementById('controls');
  const zoomRange = document.getElementById('zoomRange');
  const zoomInBtn = document.getElementById('zoomInBtn');
  const zoomOutBtn = document.getElementById('zoomOutBtn');
  const resetBtn = document.getElementById('resetBtn');
  const changeBtn = document.getElementById('changeBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const exportStatus = document.getElementById('exportStatus');
  const exportCanvas = document.getElementById('exportCanvas');

  let photoImg = null;        // HTMLImageElement used for drawing (preview + export)
  let photoLoaded = false;
  let photoObjectUrl = null;

  const state = { scale: 1, offsetX: 0, offsetY: 0 }; // scale: 1..4, offsets: fraction of box size

  // ---------- geometry helpers ----------

  function computeLayout(boxW, boxH) {
    const base = Math.max(boxW / photoImg.naturalWidth, boxH / photoImg.naturalHeight);
    const scale = base * state.scale;
    const width = photoImg.naturalWidth * scale;
    const height = photoImg.naturalHeight * scale;
    const centerX = boxW * (0.5 + state.offsetX);
    const centerY = boxH * (0.5 + state.offsetY);
    return { left: centerX - width / 2, top: centerY - height / 2, width, height };
  }

  function clampState(boxW, boxH) {
    if (!photoLoaded) return;
    const base = Math.max(boxW / photoImg.naturalWidth, boxH / photoImg.naturalHeight);
    const scale = base * state.scale;
    const dispW = photoImg.naturalWidth * scale;
    const dispH = photoImg.naturalHeight * scale;
    const maxOffX = Math.max(0, (dispW / boxW - 1) / 2);
    const maxOffY = Math.max(0, (dispH / boxH - 1) / 2);
    state.offsetX = Math.min(maxOffX, Math.max(-maxOffX, state.offsetX));
    state.offsetY = Math.min(maxOffY, Math.max(-maxOffY, state.offsetY));
  }

  function currentBoxSize() {
    const w = photoWindow.clientWidth || BOX.w;
    const h = photoWindow.clientHeight || BOX.h;
    return { w, h };
  }

  function renderPreview() {
    if (!photoLoaded) return;
    const { w, h } = currentBoxSize();
    const layout = computeLayout(w, h);
    userPhoto.style.left = layout.left + 'px';
    userPhoto.style.top = layout.top + 'px';
    userPhoto.style.width = layout.width + 'px';
    userPhoto.style.height = layout.height + 'px';
  }

  function applyScale(newScale, skipSlider) {
    state.scale = Math.max(1, Math.min(4, newScale));
    const { w, h } = currentBoxSize();
    clampState(w, h);
    if (!skipSlider) zoomRange.value = Math.round(state.scale * 100);
    renderPreview();
  }

  function resetState() {
    state.scale = 1;
    state.offsetX = 0;
    state.offsetY = 0;
    zoomRange.value = 100;
    renderPreview();
  }

  // ---------- photo loading ----------

  function openFilePicker() {
    fileInput.value = '';
    fileInput.click();
  }

  function finishLoadingImage(img) {
    photoImg = img;
    photoLoaded = true;
    userPhoto.src = img.src;
    userPhoto.hidden = false;
    uploadPrompt.hidden = true;
    controls.hidden = false;
    exportStatus.textContent = '';
    exportStatus.classList.remove('error');
    resetState();
    requestAnimationFrame(renderPreview);
  }

  function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) return;

    if (photoObjectUrl) {
      URL.revokeObjectURL(photoObjectUrl);
      photoObjectUrl = null;
    }

    const url = URL.createObjectURL(file);
    const probe = new Image();
    probe.onload = () => {
      const needsResize = probe.naturalWidth > MAX_PHOTO_DIM || probe.naturalHeight > MAX_PHOTO_DIM;
      if (!needsResize) {
        photoObjectUrl = url;
        finishLoadingImage(probe);
        return;
      }
      // downscale large photos onto an offscreen canvas for smooth interaction
      const ratio = Math.min(MAX_PHOTO_DIM / probe.naturalWidth, MAX_PHOTO_DIM / probe.naturalHeight);
      const cw = Math.round(probe.naturalWidth * ratio);
      const ch = Math.round(probe.naturalHeight * ratio);
      const tmp = document.createElement('canvas');
      tmp.width = cw;
      tmp.height = ch;
      tmp.getContext('2d').drawImage(probe, 0, 0, cw, ch);
      URL.revokeObjectURL(url);
      tmp.toBlob((blob) => {
        const smallUrl = URL.createObjectURL(blob);
        const final = new Image();
        final.onload = () => {
          photoObjectUrl = smallUrl;
          finishLoadingImage(final);
        };
        final.src = smallUrl;
      }, 'image/jpeg', 0.95);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      exportStatus.textContent = 'ছবিটি পড়া যায়নি, আবার চেষ্টা করুন।';
      exportStatus.classList.add('error');
    };
    probe.src = url;
  }

  // ---------- events: upload ----------

  uploadPrompt.addEventListener('click', openFilePicker);
  changeBtn.addEventListener('click', openFilePicker);
  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleFile(file);
  });

  // drag & drop on desktop
  ['dragover', 'dragenter'].forEach(evt => {
    stage.addEventListener(evt, (e) => { e.preventDefault(); });
  });
  stage.addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });

  // ---------- events: zoom ----------

  zoomRange.addEventListener('input', () => {
    applyScale(Number(zoomRange.value) / 100, true);
  });
  zoomInBtn.addEventListener('click', () => applyScale(state.scale + 0.15));
  zoomOutBtn.addEventListener('click', () => applyScale(state.scale - 0.15));
  resetBtn.addEventListener('click', resetState);

  photoWindow.addEventListener('wheel', (e) => {
    if (!photoLoaded) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 1 / 1.08;
    applyScale(state.scale * factor);
  }, { passive: false });

  photoWindow.addEventListener('dblclick', () => { if (photoLoaded) resetState(); });

  // ---------- events: drag + pinch (pointer events) ----------

  const activePointers = new Map();
  let dragState = null;
  let pinchState = null;

  function distanceBetween(map) {
    const pts = [...map.values()];
    const dx = pts[0].x - pts[1].x;
    const dy = pts[0].y - pts[1].y;
    return Math.hypot(dx, dy);
  }

  photoWindow.addEventListener('pointerdown', (e) => {
    if (!photoLoaded) return;
    photoWindow.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      dragState = { startX: e.clientX, startY: e.clientY, startOffX: state.offsetX, startOffY: state.offsetY };
      photoWindow.classList.add('dragging');
    } else if (activePointers.size === 2) {
      dragState = null;
      pinchState = { startDist: distanceBetween(activePointers), startScale: state.scale };
    }
  });

  photoWindow.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size >= 2 && pinchState) {
      const dist = distanceBetween(activePointers);
      const ratio = dist / pinchState.startDist;
      applyScale(pinchState.startScale * ratio);
    } else if (dragState && activePointers.size === 1) {
      const { w, h } = currentBoxSize();
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      state.offsetX = dragState.startOffX + dx / w;
      state.offsetY = dragState.startOffY + dy / h;
      clampState(w, h);
      renderPreview();
    }
  });

  function endPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchState = null;
    if (activePointers.size === 0) {
      dragState = null;
      photoWindow.classList.remove('dragging');
    } else if (activePointers.size === 1) {
      const remaining = [...activePointers.values()][0];
      dragState = { startX: remaining.x, startY: remaining.y, startOffX: state.offsetX, startOffY: state.offsetY };
    }
  }
  photoWindow.addEventListener('pointerup', endPointer);
  photoWindow.addEventListener('pointercancel', endPointer);
  photoWindow.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') endPointer(e); });

  // ---------- responsive re-layout ----------

  window.addEventListener('resize', () => { if (photoLoaded) renderPreview(); });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => { if (photoLoaded) renderPreview(); });
  }

  // ---------- export (full-resolution PNG) ----------

  function roundedRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function exportCard() {
    if (!photoLoaded) {
      exportStatus.textContent = 'প্রথমে একটি ছবি আপলোড করুন।';
      exportStatus.classList.add('error');
      openFilePicker();
      return;
    }
    if (!bgImg.complete || bgImg.naturalWidth === 0) {
      exportStatus.textContent = 'ডিজাইন এখনো লোড হচ্ছে, একটু পর আবার চেষ্টা করুন।';
      exportStatus.classList.add('error');
      return;
    }

    exportStatus.classList.remove('error');
    exportStatus.textContent = 'তৈরি হচ্ছে...';
    downloadBtn.disabled = true;

    requestAnimationFrame(() => {
      try {
        exportCanvas.width = bgImg.naturalWidth;
        exportCanvas.height = bgImg.naturalHeight;
        const ctx = exportCanvas.getContext('2d');
        ctx.clearRect(0, 0, exportCanvas.width, exportCanvas.height);
        ctx.drawImage(bgImg, 0, 0, exportCanvas.width, exportCanvas.height);

        ctx.save();
        roundedRectPath(ctx, BOX.x, BOX.y, BOX.w, BOX.h, BOX.r);
        ctx.clip();
        const layout = computeLayout(BOX.w, BOX.h);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(photoImg, BOX.x + layout.left, BOX.y + layout.top, layout.width, layout.height);
        ctx.restore();

        exportCanvas.toBlob((blob) => {
          if (!blob) {
            exportStatus.textContent = 'দুঃখিত, ডাউনলোড ব্যর্থ হয়েছে। আবার চেষ্টা করুন।';
            exportStatus.classList.add('error');
            downloadBtn.disabled = false;
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'islami-sommelon-2027-photo-card.png';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          exportStatus.textContent = 'ডাউনলোড সম্পন্ন হয়েছে!';
          downloadBtn.disabled = false;
        }, 'image/png');
      } catch (err) {
        exportStatus.textContent = 'দুঃখিত, একটি সমস্যা হয়েছে। আবার চেষ্টা করুন।';
        exportStatus.classList.add('error');
        downloadBtn.disabled = false;
      }
    });
  }

  downloadBtn.addEventListener('click', exportCard);

})();
