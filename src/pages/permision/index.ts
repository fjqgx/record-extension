import { Cmd, RequestPermissionType } from "../../interface";

/**
 * 权限申请页
 *
 * 注意：入口来自 tabs.ts 的 chrome.tabs.create({ url: '...?type=1' })
 * 因此必须从 search 参数读取 type；同时兼容旧版的 hash（#1）写法。
 */
const urlParams = new URLSearchParams(window.location.search);
const hashType: string = window.location.hash.replace(/^#/, "");
const rawType: string = urlParams.get("type") || hashType;
const type: number = parseInt(rawType, 10);

let constraints: MediaStreamConstraints | undefined = undefined;
let deviceLabel: string = "麦克风和摄像头";

switch (type) {
  case RequestPermissionType.Audio:
    constraints = { audio: true };
    deviceLabel = "麦克风";
    break;

  case RequestPermissionType.Camera:
    constraints = { video: true };
    deviceLabel = "摄像头";
    break;

  case RequestPermissionType.All:
    constraints = { audio: true, video: true };
    deviceLabel = "麦克风和摄像头";
    break;
}

const styles = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; height: 100%; }
  body {
    display: flex; align-items: center; justify-content: center;
    background: #F3F5F9;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
    color: #1F2937;
  }
  .perm-card {
    width: 420px; padding: 36px 32px 32px;
    background: #FFFFFF; border-radius: 16px;
    box-shadow: 0 8px 32px rgba(31, 41, 55, 0.08);
    text-align: center;
  }
  .perm-icon {
    width: 56px; height: 56px; margin: 0 auto 18px;
    border-radius: 50%; background: #EFF6FF;
    display: flex; align-items: center; justify-content: center;
  }
  .perm-card h1 { margin: 0 0 10px; font-size: 18px; font-weight: 600; }
  .perm-card p { margin: 0; font-size: 13px; line-height: 1.7; color: #6B7280; }
  .perm-state {
    margin-top: 22px; min-height: 20px;
    font-size: 12px; color: #9CA3AF;
  }
  .spinner {
    display: inline-block; width: 16px; height: 16px; vertical-align: -3px;
    margin-right: 8px; border: 2px solid #DBEAFE;
    border-top-color: #3B82F6; border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .perm-retry {
    margin-top: 20px; padding: 9px 22px;
    background: #3B82F6; color: #FFFFFF;
    border: none; border-radius: 999px;
    font-size: 13px; cursor: pointer;
  }
  .perm-retry:hover { background: #2563EB; }
  .perm-icon.error { background: #FEF2F2; }
  .perm-icon.success { background: #ECFDF5; }
`;

const micIcon = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><line x1="12" y1="17" x2="12" y2="22"/><line x1="8" y1="22" x2="16" y2="22"/></svg>`;
const cameraIcon = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#3B82F6" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 11 6-3v8l-6-3z"/></svg>`;
const checkIcon = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`;
const warnIcon = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#DC2626" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/></svg>`;

const initialIcon = type === RequestPermissionType.Camera ? cameraIcon : micIcon;

document.head.insertAdjacentHTML("beforeend", `<style>${styles}</style>`);
document.body.innerHTML = `
  <main class="perm-card">
    <div class="perm-icon" id="perm-icon">${initialIcon}</div>
    <h1 id="perm-title">正在请求${deviceLabel}权限</h1>
    <p id="perm-desc">请在浏览器弹出的权限提示中点击「允许」</p>
    <div class="perm-state" id="perm-state"><span class="spinner"></span>等待授权…</div>
    <button class="perm-retry" id="perm-retry" hidden>重新请求</button>
  </main>
`;

function setResult (state: "success" | "error", title: string, desc: string, detail: string): void {
  const iconEl = document.getElementById("perm-icon");
  const titleEl = document.getElementById("perm-title");
  const descEl = document.getElementById("perm-desc");
  const stateEl = document.getElementById("perm-state");
  const retryEl = document.getElementById("perm-retry") as HTMLButtonElement | null;

  if (iconEl) {
    iconEl.className = `perm-icon ${state}`;
    iconEl.innerHTML = state === "success" ? checkIcon : warnIcon;
  }
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  if (stateEl) stateEl.textContent = detail;
  if (retryEl) retryEl.hidden = state !== "error";
}

function requestPermission (): void {
  if (!constraints || !navigator.mediaDevices) {
    setResult("error", "无法请求权限", "未识别到需要申请的设备类型，或当前环境不支持设备访问。", "请关闭此页面后重新从扩展发起录制。");
    return;
  }

  navigator.mediaDevices.getUserMedia(constraints).then((mediaStream: MediaStream) => {
    // 权限已拿到，立刻释放设备，真正的录制在 offscreen 文档中进行
    mediaStream.getTracks().forEach((track: MediaStreamTrack) => track.stop());

    let seconds: number = 3;
    setResult("success", "权限已开启", "请关闭此页面，回到扩展重新发起录制。", `${seconds} 秒后自动关闭此页面`);

    const timer: number = window.setInterval(() => {
      seconds -= 1;
      if (seconds > 0) {
        setResult("success", "权限已开启", "请关闭此页面，回到扩展重新发起录制。", `${seconds} 秒后自动关闭此页面`);
      } else {
        window.clearInterval(timer);
        // tabs.create 打开的标签在页面内无法用 window.close() 关闭，交给 SW 关闭
        chrome.runtime.sendMessage({ cmd: Cmd.CloseTab });
        window.close();
      }
    }, 1000);
  }).catch((err: DOMException) => {
    const name: string = err && err.name ? err.name : "Error";
    let hint: string = `请检查设备是否正常或是否被其他程序占用（${name}）。`;
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      hint = "权限被拒绝。请点击地址栏左侧的站点图标，把麦克风/摄像头权限改为「允许」后重试。";
    } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      hint = "没有检测到可用设备，请确认麦克风/摄像头已正确连接。";
    } else if (name === "NotReadableError" || name === "TrackStartError") {
      hint = "设备被其他程序占用，请关闭其他使用摄像头/麦克风的软件后重试。";
    }
    setResult("error", "权限获取失败", hint, `错误类型：${name}`);
  });
}

const retryButton = document.getElementById("perm-retry") as HTMLButtonElement | null;
if (retryButton) {
  retryButton.addEventListener("click", () => {
    const stateEl = document.getElementById("perm-state");
    if (stateEl) stateEl.innerHTML = `<span class="spinner"></span>等待授权…`;
    retryButton.hidden = true;
    requestPermission();
  });
}

requestPermission();
