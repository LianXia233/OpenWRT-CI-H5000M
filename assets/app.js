(function () {
  'use strict';

  const PRESETS = {
    standard: { blur: 3, alpha: 86, label: '标准轻透白底' },
    clear: { blur: 10, alpha: 94, label: '极简纯白高对比' },
    vibrant: { blur: 0, alpha: 78, label: '沉浸壁纸透视' }
  };
  const STORAGE_KEY = window.PAGE_PREFS_KEY || 'owrt_pages_prefs_v1';
  const WALLPAPERS = (Array.isArray(window.WALLPAPERS) && window.WALLPAPERS.length >= 2)
    ? window.WALLPAPERS
    : [
        'https://files.seeusercontent.com/2026/10/31/aE1a/145952531_p1.jpg',
        'https://files.seeusercontent.com/2026/06/29/uu4H/bg1.jpg'
      ];
  const LOCAL_WP = window.LOCAL_WALLPAPER || '';
  const DEFAULT_REMOTE_WP = WALLPAPERS[0];

  function $(id) { return document.getElementById(id); }

  function readPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writePrefs(patch) {
    try {
      const next = Object.assign({}, readPrefs(), patch);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable; keep session-only state.
    }
  }

  function getMode() {
    return document.documentElement.getAttribute('data-overlay') || document.body.getAttribute('data-overlay') || 'standard';
  }

  let toastTimer = null;
  function showToast(msg) {
    const toast = $('toast');
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast('已复制' + label);
    } catch {
      showToast('复制失败，请手动选中复制');
    }
    document.body.removeChild(ta);
  }

  function copyText(text, label = '内容') {
    if (!text) {
      showToast('没有可复制的内容');
      return;
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text)
        .then(() => showToast('已复制' + label))
        .catch(() => fallbackCopy(text, label));
    } else {
      fallbackCopy(text, label);
    }
  }

  function smoothScrollBehavior() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  function setZen(enable) {
    const next = typeof enable === 'boolean' ? enable : !document.body.classList.contains('zen-mode');
    document.body.classList.toggle('zen-mode', next);
    const panel = $('wallpaperPanel');
    if (panel) panel.classList.remove('open');
    const toggleBtn = $('wallpaperToggleBtn');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    if (next) showToast('已进入纯享壁纸模式，按 ESC 退出');
  }

  function initWallpaperControls() {
    const toggleBtn = $('wallpaperToggleBtn');
    const panel = $('wallpaperPanel');
    const blurSlider = $('blurSlider');
    const blurVal = $('blurValLabel');
    const alphaSlider = $('alphaSlider');
    const alphaVal = $('alphaValLabel');

    function setPanelOpen(open) {
      if (!panel || !toggleBtn) return;
      panel.classList.toggle('open', open);
      toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    if (toggleBtn && panel) {
      toggleBtn.addEventListener('click', e => {
        e.stopPropagation();
        setPanelOpen(!panel.classList.contains('open'));
      });
      panel.addEventListener('click', e => e.stopPropagation());
      document.addEventListener('click', e => {
        if (panel.classList.contains('open') && !panel.contains(e.target) && !toggleBtn.contains(e.target)) {
          setPanelOpen(false);
        }
      });
    }

    function syncThumbActive() {
      const current = window.currentWallpaperUrl || DEFAULT_REMOTE_WP;
      document.querySelectorAll('.wp-thumb-btn').forEach(btn => {
        let target = null;
        if (btn.hasAttribute('data-wp-local')) {
          target = btn.getAttribute('data-wp-local') || LOCAL_WP;
        } else {
          const idx = Number(btn.getAttribute('data-wp-index'));
          target = WALLPAPERS[idx];
        }
        btn.classList.toggle('active', !!target && target === current);
        btn.setAttribute('aria-pressed', target === current ? 'true' : 'false');
      });
    }

    function applyWallpaper(url, persist, msg) {
      if (!url) return;
      window.currentWallpaperUrl = url;
      document.documentElement.style.setProperty('--wallpaper-url', `url('${url}')`);
      syncThumbActive();
      if (persist) writePrefs({ wallpaperUrl: url });
      if (msg) showToast(msg);
    }

    document.querySelectorAll('.wp-thumb-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        let url = null;
        let label = '';
        if (btn.hasAttribute('data-wp-local')) {
          url = btn.getAttribute('data-wp-local') || LOCAL_WP;
          label = '本地典藏壁纸';
        } else {
          const idx = Number(btn.getAttribute('data-wp-index'));
          url = WALLPAPERS[idx];
          label = `壁纸 ${idx + 1}`;
        }
        if (url) applyWallpaper(url, true, `已切换至${label}`);
      });
    });

    function setMode(mode, persist = true, notify = false) {
      if (!PRESETS[mode]) mode = 'standard';
      document.documentElement.setAttribute('data-overlay', mode);
      document.body.setAttribute('data-overlay', mode);
      document.documentElement.style.removeProperty('--wallpaper-blur');
      document.documentElement.style.removeProperty('--card-alpha');

      const p = PRESETS[mode];
      if (blurSlider) blurSlider.value = String(p.blur);
      if (blurVal) blurVal.textContent = `${p.blur}px`;
      if (alphaSlider) alphaSlider.value = String(p.alpha);
      if (alphaVal) alphaVal.textContent = `${p.alpha}%`;

      document.querySelectorAll('.wp-mode-btn').forEach(b => {
        const active = b.getAttribute('data-overlay-mode') === mode;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });

      if (persist) writePrefs({ overlayMode: mode, blur: null, alpha: null });
      if (notify) showToast(`外观模式：${p.label}`);
    }

    document.querySelectorAll('.wp-mode-btn').forEach(btn => {
      btn.addEventListener('click', () => setMode(btn.getAttribute('data-overlay-mode'), true, true));
    });

    if (blurSlider) {
      blurSlider.addEventListener('input', e => {
        const v = e.target.value;
        document.documentElement.style.setProperty('--wallpaper-blur', `${v}px`);
        if (blurVal) blurVal.textContent = `${v}px`;
        writePrefs({ blur: Number(v) });
      });
    }

    if (alphaSlider) {
      alphaSlider.addEventListener('input', e => {
        const v = e.target.value;
        document.documentElement.style.setProperty('--card-alpha', (v / 100).toFixed(2));
        if (alphaVal) alphaVal.textContent = `${v}%`;
        writePrefs({ alpha: Number(v) });
      });
    }

    // Restore saved state or sync sliders to current defaults.
    const prefs = readPrefs();
    const mode = getMode();
    setMode(mode, false, false);
    if (typeof prefs.blur === 'number') {
      document.documentElement.style.setProperty('--wallpaper-blur', `${prefs.blur}px`);
      if (blurSlider) blurSlider.value = String(prefs.blur);
      if (blurVal) blurVal.textContent = `${prefs.blur}px`;
    }
    if (typeof prefs.alpha === 'number') {
      document.documentElement.style.setProperty('--card-alpha', (prefs.alpha / 100).toFixed(2));
      if (alphaSlider) alphaSlider.value = String(prefs.alpha);
      if (alphaVal) alphaVal.textContent = `${prefs.alpha}%`;
    }
    const initUrl = prefs.wallpaperUrl && (WALLPAPERS.includes(prefs.wallpaperUrl) || (LOCAL_WP && prefs.wallpaperUrl === LOCAL_WP))
      ? prefs.wallpaperUrl
      : (window.currentWallpaperUrl || DEFAULT_REMOTE_WP);
    applyWallpaper(initUrl, false);

    const zenBtn = $('zenModeBtn');
    const zenExitBtn = $('zenExitBtn');
    if (zenBtn) zenBtn.addEventListener('click', () => setZen(true));
    if (zenExitBtn) zenExitBtn.addEventListener('click', () => setZen(false));

    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (document.body.classList.contains('zen-mode')) {
        setZen(false);
        return;
      }
      if (panel && panel.classList.contains('open')) {
        setPanelOpen(false);
      }
    });
  }

  function initHeaderAndNav() {
    const mobileBtn = $('mobileMenuBtn');
    const navLinks = $('navLinks');
    const progressBar = $('readingProgress');
    const backTopBtn = $('backToTopBtn');
    const header = document.querySelector('.site-header');

    function setMenuOpen(open) {
      if (!navLinks || !mobileBtn) return;
      navLinks.classList.toggle('open', open);
      mobileBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      mobileBtn.setAttribute('aria-label', open ? '收起菜单' : '展开菜单');
    }

    if (mobileBtn && navLinks) {
      mobileBtn.addEventListener('click', e => {
        e.stopPropagation();
        setMenuOpen(!navLinks.classList.contains('open'));
      });
      navLinks.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => setMenuOpen(false));
      });
      document.addEventListener('click', e => {
        if (!navLinks.classList.contains('open')) return;
        if (header && !header.contains(e.target)) setMenuOpen(false);
      });
      window.addEventListener('resize', () => {
        if (window.innerWidth > 1060) setMenuOpen(false);
      });
      window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && navLinks.classList.contains('open')) {
          setMenuOpen(false);
          mobileBtn.focus();
        }
      });
    }

    const navAnchors = navLinks ? Array.from(navLinks.querySelectorAll('a[href^="#"]')) : [];
    const sectionIds = navAnchors.map(a => a.getAttribute('href').slice(1)).filter(Boolean);

    function onScroll() {
      if (progressBar) {
        const doc = document.documentElement;
        const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
        progressBar.style.width = `${Math.min(100, Math.max(0, (window.scrollY / maxScroll) * 100))}%`;
      }
      if (backTopBtn) backTopBtn.classList.toggle('visible', window.scrollY > 600);

      let currentId = '';
      const threshold = (header ? header.offsetHeight : 66) + 90;
      for (const id of sectionIds) {
        const el = $(id);
        if (el && el.getBoundingClientRect().top <= threshold) currentId = id;
      }
      navAnchors.forEach(a => {
        const active = a.getAttribute('href') === `#${currentId}`;
        a.classList.toggle('active', active);
        if (active) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (backTopBtn) {
      backTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: smoothScrollBehavior() }));
    }

    document.addEventListener('click', e => {
      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        copyText(copyBtn.getAttribute('data-copy') || '', copyBtn.getAttribute('data-copy-label') || '内容');
      }
    });
  }

  window.appCopy = copyText;
  window.appCommonUI = { initHeaderAndNav, initWallpaperControls, copyText, showToast, smoothScrollBehavior };
})();


(function () {
  'use strict';

  const { copyText, showToast, initHeaderAndNav, initWallpaperControls } = window.appCommonUI;

  const REPO_OWNER = 'LianXia233';
  const REPO_NAME = 'OpenWRT-CI-H5000M';
  const PROXY_BASE = 'https://gh.acg2.mom/';
  const API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=100`;
  const CACHE_KEY = 'h5000m_ci_releases_raw_v1';
  const CACHE_TTL_MS = 15 * 60 * 1000;

  let currentDownloadMode = 'proxy';
  let latestReleasesData = [];
  let hasLiveData = false;
  let isFetching = false;
  let selectedModem = 'all';
  let searchQuery = '';
  let assetLookup = new Map();

  function $(id) { return document.getElementById(id); }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, s => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[s]));
  }

  function formatDownloadUrl(rawUrl) {
    if (!rawUrl) return '';
    return currentDownloadMode === 'proxy' ? PROXY_BASE + rawUrl : rawUrl;
  }

  function formatBytes(bytes, decimals = 2) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
  }

  function formatDate(dateString) {
    if (!dateString) return '';
    const d = new Date(dateString);
    if (Number.isNaN(d.getTime())) return String(dateString);
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const ASSET_RE = /^H5000M-(MT5700M|MT5700)-([a-z0-9]+(?:-[a-z0-9]+)?)-(\d{2}\.\d{2}\.\d{2})-(sysupgrade|factory|combined(?:-efi)?|image(?:-efi)?)\.(bin|itb|img\.gz|vmdk|iso)$/i;
  const LEGACY_DATE_RE = /^H5000M-(MT5700M|MT5700)-(\d{8})-(sysupgrade|factory|combined(?:-efi)?|image(?:-efi)?)\.(bin|itb|img\.gz|vmdk|iso)$/i;
  const LEGACY_RE = /^H5000M-(MT5700M|MT5700)-.+\.(bin|itb|img\.gz|vmdk|iso)$/i;

  function parseAssetName(name) {
    const n = name || '';
    const m = ASSET_RE.exec(n);
    if (m) {
      return { modem: m[1], arch: m[2], date: ('20' + m[3]).replace(/\./g, '-'), slug: m[4], ext: m[5], primary: m[4] === 'sysupgrade', legacy: false };
    }
    const ld = LEGACY_DATE_RE.exec(n);
    if (ld) {
      const d = ld[2];
      return { modem: ld[1], arch: '', date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, slug: ld[3], ext: ld[4], primary: ld[3] === 'sysupgrade', legacy: false };
    }
    const l = LEGACY_RE.exec(n);
    if (l) {
      return { modem: l[1], arch: '', date: '', slug: '', ext: l[2], primary: /-sysupgrade\.bin$/i.test(n), legacy: true };
    }
    return null;
  }

  function parseShaMap(body) {
    const map = {};
    if (!body) return map;
    const re = /([0-9a-f]{64})\s+\*?([^\s`]+)/gi;
    let m;
    while ((m = re.exec(body)) !== null) {
      map[m[2]] = m[1].toLowerCase();
    }
    return map;
  }

  function getReleaseModem(rel) {
    for (const a of (rel.assets || [])) {
      const info = parseAssetName(a.name);
      if (info && info.modem) return info.modem.toUpperCase() === 'MT5700M' ? 'MT5700M' : 'MT5700';
    }
    const tag = String(rel.tag_name || '');
    if (tag.includes('MT5700M')) return 'MT5700M';
    if (tag.includes('MT5700')) return 'MT5700';
    return '';
  }

  function renderAssetList(rel, relIndex, shaMap) {
    const items = (rel.assets || [])
      .map((asset, idx) => ({ asset, info: parseAssetName(asset.name), idx }))
      .filter(x => x.info);

    if (items.length === 0) {
      return `<p style="font-size: 0.85rem; color: var(--text-muted); padding: 6px 0;">本 Release 暂无可识别的完整固件资产（可能仍在上传或已被轮换清理），请点击下方链接查看 Release 详情。</p>`;
    }

    const primary = items.find(x => x.info.primary);
    return `<div class="asset-list">` + items.map(({ asset, info }) => {
      const isPrimary = !!primary && asset === primary.asset;
      const rawUrl = asset.browser_download_url;
      const dlUrl = formatDownloadUrl(rawUrl);
      const lookupKey = `${relIndex}:${asset.name}`;
      assetLookup.set(lookupKey, { url: dlUrl, name: asset.name, sha: shaMap[asset.name] || '' });

      const label = isPrimary ? '主固件' : (info.slug || (info.legacy ? '旧命名镜像' : '固件'));
      const badgeClass = isPrimary ? 'fw-badge-src' : 'fw-badge-classic';
      const meta = [formatBytes(asset.size)];
      if (info.modem) meta.push(`模组 ${info.modem}`);
      if (info.arch) meta.push(`架构 ${info.arch}`);
      if (info.date) meta.push(`编译 ${info.date}`);
      if (info.legacy) meta.push('旧命名');
      if (typeof asset.download_count === 'number') meta.push(`下载 ${asset.download_count} 次`);
      const sha = shaMap[asset.name] || '';

      return `
        <div class="asset-row ${isPrimary ? 'is-primary' : ''}">
          <div class="asset-info">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
              <span class="fw-badge ${badgeClass}">${escapeHtml(label)}</span>
            </div>
            <div class="asset-name">${escapeHtml(asset.name)}</div>
            <div class="asset-meta">${meta.map(m => escapeHtml(m)).join(' · ')}</div>
          </div>
          <div class="asset-btns">
            ${sha ? `<button class="btn btn-secondary btn-xs" type="button" data-action="copy-asset-sha" data-key="${escapeHtml(lookupKey)}" title="复制该固件 SHA256 校验值">SHA256</button>` : ''}
            <button class="btn btn-secondary btn-xs" type="button" data-action="copy-asset-link" data-key="${escapeHtml(lookupKey)}">复制链接</button>
            <a href="${escapeHtml(dlUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" download>
              ${currentDownloadMode === 'proxy' ? '极速下载' : '直接下载'}
            </a>
          </div>
        </div>
      `;
    }).join('') + `</div>`;
  }

  function getFilteredReleases() {
    return (latestReleasesData || []).filter(rel => {
      if (rel.draft) return false;
      const modem = getReleaseModem(rel);
      if (selectedModem !== 'all' && modem !== selectedModem) return false;
      if (searchQuery) {
        const assetNames = (rel.assets || []).map(a => a.name).join(' ');
        const hay = `${rel.name || ''} ${rel.tag_name || ''} ${modem} ${assetNames}`.toLowerCase();
        if (!hay.includes(searchQuery)) return false;
      }
      return true;
    });
  }

  function renderFallbackBuildStatus(errorMsg) {
    const container = $('releases-container');
    if (!container) return;
    $('resultCountText').textContent = '未获取到实时 Release 列表';
    container.innerHTML = `
      <div class="release-block glass-card">
        ${errorMsg ? `
          <div class="tip-banner tip-warn" style="margin-top:0;">
            <strong>云端 Release 获取失败</strong>：${escapeHtml(errorMsg)}。可点击「刷新检测」重试，或直接前往 GitHub Releases 查看。
          </div>
        ` : ''}
        <div class="release-head">
          <div>
            <div class="release-title-row">
              <h3 class="release-title">云端 Actions 定时构建 / 参考发布规则</h3>
              <span class="fw-badge fw-badge-pro">每周一 05:00（北京）构建</span>
            </div>
            <p class="release-sub">每次定时并行编译 MT5700 与 MT5700M 两套固件；每个模组拥有独立 Release Tag，编译成功发布后按策略轮换旧版本。</p>
          </div>
        </div>
        <div class="asset-row">
          <div class="asset-info">
            <div class="asset-name">H5000M-&lt;模组&gt;-&lt;架构&gt;-&lt;YY.MM.DD&gt;-sysupgrade.bin</div>
            <div class="asset-meta">模组段取 MT5700 或 MT5700M；包含模组管理、风扇温控、网络热备、TTYD 与 HomeProxy</div>
          </div>
          <span class="fw-badge fw-badge-src">编译完毕即发布</span>
        </div>
        <div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:flex-end;">
          <button class="btn btn-secondary btn-sm" type="button" data-action="retry-fetch">重试拉取</button>
          <a href="https://github.com/${REPO_OWNER}/${REPO_NAME}/actions" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">查看 Actions 构建流程 ↗</a>
          <a href="https://github.com/${REPO_OWNER}/${REPO_NAME}/releases" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">前往 GitHub Releases ↗</a>
        </div>
      </div>`;
  }

  function renderReleases(releases) {
    const container = $('releases-container');
    if (!container) return;
    assetLookup = new Map();

    const list = Array.isArray(releases) ? releases.filter(r => !r.draft) : [];
    const filtered = getFilteredReleases();
    const fwTotal = filtered.reduce((sum, rel) => sum + (rel.assets || []).filter(a => parseAssetName(a.name)).length, 0);
    $('resultCountText').textContent = `共 ${filtered.length} 个匹配版本 · ${fwTotal} 个可识别固件文件`;

    if (list.length === 0) {
      renderFallbackBuildStatus();
      return;
    }

    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="glass-card empty-state">
          <h3>未找到匹配的模组固件</h3>
          <p>可尝试切换软件栈筛选或清空搜索关键词。</p>
          <div class="empty-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="reset-release-filters">重置筛选</button>
          </div>
        </div>`;
      return;
    }

    container.innerHTML = filtered.map((rel, index) => {
      const isLatest = index === 0;
      const releaseDate = formatDate(rel.published_at || rel.created_at);
      const infos = (rel.assets || []).map(a => parseAssetName(a.name)).filter(Boolean);
      const modem = getReleaseModem(rel);
      const shaMap = parseShaMap(rel.body || '');
      const metaParts = [];
      if (modem) metaParts.push(`模组方案 ${modem}`);
      if (infos[0] && infos[0].date) metaParts.push(`编译日期 ${infos[0].date}`);
      metaParts.push(`固件 ${infos.length} 个`);

      return `
        <article class="release-block glass-card">
          <div class="release-head">
            <div>
              <div class="release-title-row">
                <h3 class="release-title">${escapeHtml(rel.name || rel.tag_name)}</h3>
                ${isLatest ? '<span class="fw-badge fw-badge-src">最新版本</span>' : ''}
              </div>
              <div class="release-sub">
                <span>发布于 ${escapeHtml(releaseDate)}</span>
                ${modem ? `<span>软件栈：<strong>${escapeHtml(modem)}</strong></span>` : ''}
                <a href="${escapeHtml(rel.html_url || '#')}" target="_blank" rel="noopener noreferrer">查看 GitHub Release ↗</a>
              </div>
            </div>
            <span class="fw-badge ${currentDownloadMode === 'proxy' ? 'fw-badge-src' : 'fw-badge-classic'}">
              ${currentDownloadMode === 'proxy' ? 'ACG2 加速通道已启用' : 'GitHub 官方原链'}
            </span>
          </div>

          <div class="fw-badge-row">
            <span class="fw-badge fw-badge-classic">${escapeHtml(rel.tag_name)}</span>
            ${metaParts.map(x => `<span class="fw-badge fw-badge-neutral">${escapeHtml(x)}</span>`).join('')}
          </div>

          ${renderAssetList(rel, list.indexOf(rel), shaMap)}

          ${rel.body ? `
            <details class="release-body-details">
              <summary>展开完整发布说明、SHA256 与构建信息</summary>
              <pre class="release-body-pre">${escapeHtml(rel.body)}</pre>
            </details>
          ` : ''}
        </article>
      `;
    }).join('');
  }

  function setStatus(text, state) {
    const el = $('releaseStatusText');
    const dot = $('releasePulseDot');
    if (el) el.textContent = text;
    if (dot) {
      dot.classList.toggle('is-loading', state === 'loading');
      dot.classList.toggle('is-fallback', state === 'fallback');
    }
  }

  async function fetchReleases(forceRefresh = false) {
    if (isFetching) return;
    isFetching = true;
    const btn = $('refreshBtn');
    if (btn) { btn.disabled = true; btn.classList.add('is-spinning'); }
    setStatus('正在同步 GitHub Releases (MT5700 / MT5700M)...', 'loading');

    try {
      const response = await fetch(API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
        cache: forceRefresh ? 'reload' : 'default'
      });
      if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
      const releases = await response.json();
      if (!Array.isArray(releases)) throw new Error('GitHub API 返回数据格式异常');
      latestReleasesData = releases;
      hasLiveData = true;
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data: releases })); } catch {}
      setStatus(`已同步 ${releases.filter(r => !r.draft).length} 个云端 Release`, 'ok');
      renderReleases(latestReleasesData);
    } catch (err) {
      console.warn('获取 Release 异常:', err);
      if (hasLiveData && latestReleasesData.length) {
        setStatus('实时刷新失败，已保留上次加载列表', 'fallback');
        renderReleases(latestReleasesData);
      } else {
        setStatus('云端 Release 获取失败', 'fallback');
        renderFallbackBuildStatus((err && err.message) || '未知网络错误');
      }
    } finally {
      isFetching = false;
      if (btn) { btn.disabled = false; btn.classList.remove('is-spinning'); }
    }
  }

  function loadCache() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const cached = JSON.parse(raw);
      if (!cached || !Array.isArray(cached.data) || Date.now() - cached.ts > CACHE_TTL_MS) return false;
      latestReleasesData = cached.data;
      hasLiveData = true;
      renderReleases(latestReleasesData);
      setStatus('已载入缓存数据，后台同步中...', 'loading');
      return true;
    } catch {
      return false;
    }
  }

  function getCleanProxyInput() {
    const el = $('proxy-input');
    let input = el ? el.value.trim() : '';
    if (!input) return '';
    while (input.startsWith(PROXY_BASE)) input = input.slice(PROXY_BASE.length);
    return input.replace(/^https?:\/+/, 'https://');
  }

  function updateProxyPreview() {
    const box = $('proxyPreviewBox');
    if (!box) return;
    const clean = getCleanProxyInput();
    box.textContent = clean ? `加速地址预览：${PROXY_BASE + clean}` : '加速结果预览：输入链接后在此显示完整加速地址';
  }

  window.appFetchReleases = function () { return fetchReleases(true); };
  window.appProxyJump = function () {
    const clean = getCleanProxyInput();
    if (!clean) return showToast('请先输入有效的 GitHub 链接');
    window.open(PROXY_BASE + clean, '_blank', 'noopener,noreferrer');
  };
  window.appProxyCopyFull = function () {
    const clean = getCleanProxyInput();
    if (!clean) return showToast('请先输入有效的 GitHub 链接');
    copyText(PROXY_BASE + clean, ' ACG2 加速完整链接');
  };
  window.appProxyCopyPrefix = function () {
    copyText(PROXY_BASE, '加速前缀');
  };

  function resetReleaseFilters() {
    selectedModem = 'all';
    searchQuery = '';
    document.querySelectorAll('.chip[data-modem]').forEach(c => {
      const active = c.getAttribute('data-modem') === 'all';
      c.classList.toggle('active', active);
      c.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const input = $('releaseSearchInput');
    if (input) input.value = '';
    const wrap = $('releaseSearchWrap');
    if (wrap) wrap.classList.remove('has-value');
    renderReleases(latestReleasesData);
  }

  document.addEventListener('DOMContentLoaded', () => {
    initHeaderAndNav();
    initWallpaperControls();

    const modeSwitcher = $('downloadModeSwitcher');
    if (modeSwitcher) modeSwitcher.addEventListener('click', e => {
      const btn = e.target.closest('.segment-btn');
      if (!btn) return;
      modeSwitcher.querySelectorAll('.segment-btn').forEach(b => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      currentDownloadMode = btn.getAttribute('data-mode') || 'proxy';
      renderReleases(latestReleasesData);
      showToast(currentDownloadMode === 'proxy' ? '已启用 ACG2 极速代理下载模式' : '已切换为 GitHub 官方源直连');
    });

    document.querySelectorAll('.chip[data-modem]').forEach(chip => {
      chip.addEventListener('click', () => {
        selectedModem = chip.getAttribute('data-modem') || 'all';
        document.querySelectorAll('.chip[data-modem]').forEach(c => {
          const active = c === chip;
          c.classList.toggle('active', active);
          c.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        renderReleases(latestReleasesData);
      });
    });

    const searchInput = $('releaseSearchInput');
    if (searchInput) searchInput.addEventListener('input', e => {
      searchQuery = e.target.value.trim().toLowerCase();
      const wrap = $('releaseSearchWrap');
      if (wrap) wrap.classList.toggle('has-value', !!e.target.value);
      renderReleases(latestReleasesData);
    });
    const clearBtn = $('clearReleaseSearchBtn');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      searchQuery = '';
      if (searchInput) { searchInput.value = ''; searchInput.focus(); }
      const wrap = $('releaseSearchWrap');
      if (wrap) wrap.classList.remove('has-value');
      renderReleases(latestReleasesData);
    });

    const resetBtn = $('resetReleaseFilterBtn');
    if (resetBtn) resetBtn.addEventListener('click', resetReleaseFilters);
    const refreshBtn = $('refreshBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', () => fetchReleases(true));

    document.querySelectorAll('[data-action="proxy-jump"]').forEach(b => b.addEventListener('click', () => window.appProxyJump()));
    document.querySelectorAll('[data-action="proxy-copy-full"]').forEach(b => b.addEventListener('click', () => window.appProxyCopyFull()));
    document.querySelectorAll('[data-action="proxy-copy-prefix"]').forEach(b => b.addEventListener('click', () => window.appProxyCopyPrefix()));

    const proxyInput = $('proxy-input');
    if (proxyInput) {
      proxyInput.addEventListener('input', updateProxyPreview);
      proxyInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          window.appProxyJump();
        }
      });
    }

    const container = $('releases-container');
    if (container) container.addEventListener('click', e => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-action');
      if (action === 'retry-fetch') fetchReleases(true);
      else if (action === 'reset-release-filters') resetReleaseFilters();
      else if (action === 'copy-asset-link') {
        const item = assetLookup.get(btn.getAttribute('data-key'));
        if (item) copyText(item.url, '固件下载链接');
      } else if (action === 'copy-asset-sha') {
        const item = assetLookup.get(btn.getAttribute('data-key'));
        if (item && item.sha) copyText(item.sha, ' SHA256 校验值');
      }
    });

    loadCache();
    fetchReleases(false);
  });
})();
