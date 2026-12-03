import type { Requirement } from "./preflight.ts";
export const FLUX_PRESET = "flux3_distilled_q8";
export const imagePreset = (engine: string) =>
  engine === "flux3" ? FLUX_PRESET : engine;
export function imageReferenceLimit(engine:string){
 if(engine==='flux3'){return 10;}
 if(engine==='h3image'){return 6;}
 return 8;
}
// Exact Image Studio preset, not the generic video-engine registry.
export function fluxRequirement(payload: unknown): Requirement {
  const name = "FLUX 3 [klein]";
  const label = "Standard · 8-bit (Q8) · 16 steps";
  const rows = (payload as { engines?: unknown })?.engines;
  const matches = Array.isArray(rows)
    ? rows.filter((r) => r?.engine === FLUX_PRESET)
    : [];
  const row = matches.length === 1 ? matches[0] : undefined;
  if (!row) {
    return {
      name,
      state: "unknown",
      category: "model",
      action: `${label} — API /image/engine_status chưa trả về preset chính xác. Kiểm tra trong Phosphene; không cần tải lại nếu đã Installed.`,
    };
  }
  if (row.fits_mac === false) {
    return {
      name,
      state: "missing",
      category: "model",
      action: `${label} — Phosphene báo máy không đủ cấu hình.`,
    };
  }
  if (row.partial === true || row.cached === false) {
    return {
      name,
      state: "missing",
      category: "model",
      action: `${label} — pack chưa đủ dữ liệu. Kiểm tra Models trong Phosphene.`,
    };
  }
  // Image Studio can initialize its local worker on the first generation. A worker
  // flag is not evidence that the selected model weights are missing.
  if (
    row.cached === true &&
    row.fits_mac === true &&
    (row.worker_installed !== true || row.family_installed === false)
  ) {
    return {
      name,
      state: "ready",
      category: "model",
      displayStatus: "Sẵn sàng",
      action: `${label} — weights đã có. Phosphene sẽ kiểm tra/khởi tạo runtime local khi tạo ảnh; có thể cần thiết lập runtime lần đầu. Không yêu cầu tải lại model. Lỗi runtime thật sẽ được báo khi Generate.`,
    };
  }
  if (
    row.cached === true &&
    row.fits_mac === true &&
    row.worker_installed === true &&
    row.family_installed !== false
  ) {
    return {
      name,
      state: "ready",
      category: "model",
      action: `${label} — weights và worker đã được xác minh qua Image Studio API.`,
    };
  }
  return {
    name,
    state: "unknown",
    category: "model",
    action: `${label} — API chưa xác minh đủ weights, worker hoặc RAM. Kiểm tra Image Studio, không tải lại model chỉ vì trạng thái này.`,
  };
}
