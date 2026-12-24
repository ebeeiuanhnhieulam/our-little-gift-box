/* 1) Paste your Supabase project URL and publishable key below. */
const SUPABASE_URL = "https://uazkgmwhcnehhhdecakr.supabase.co/";
const SUPABASE_KEY = "sb_publishable_J_rybLKldAthcv8ri-TkyA_CT3nhsNN";
const BUCKET = "gift-files";
const MAX_FILE_BYTES = 50 * 1024 * 1024;

const $ = (id) => document.getElementById(id);
const authView = $("authView");
const appView = $("appView");
const authForm = $("authForm");
const authMessage = $("authMessage");
const itemsGrid = $("itemsGrid");
const emptyState = $("emptyState");
const dialog = $("itemDialog");
const dialogContent = $("dialogContent");
let supabaseClient;
let currentUser = null;
let authMode = "login";
let currentFilter = "all";
let currentItems = [];
let recorder = null;
let recordedChunks = [];
let toastTimer;

function toast(message) {
  const el = $("toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}
function escapeHTML(value="") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function safeFileName(name="file") {
  return name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9._-]+/g,"-").slice(-90) || "file";
}
function friendlyKind(kind) {
  return ({photo:"Photo",video:"Video",voice:"Voice note",letter:"Letter",music:"Music",drawing:"Doodle"})[kind] || kind;
}
function setAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll(".auth-tab").forEach(b => b.classList.toggle("active", b.dataset.authTab === mode));
  $("authSubmit").textContent = mode === "login" ? "Vào hộp quà ♡" : "Tạo tài khoản ♡";
  $("passwordInput").autocomplete = mode === "login" ? "current-password" : "new-password";
}
document.querySelectorAll(".auth-tab").forEach(b => b.addEventListener("click", () => setAuthMode(b.dataset.authTab)));

async function init() {
  if (SUPABASE_URL.startsWith("PASTE_") || SUPABASE_KEY.startsWith("PASTE_")) {
    authMessage.textContent = "Trước tiên, hãy điền Supabase URL và publishable key trong app.js nhé.";
    return;
  }
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const { data: { session } } = await supabaseClient.auth.getSession();
  await handleSession(session);
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    // Defer work to avoid doing Supabase queries inside the auth callback.
    setTimeout(() => handleSession(session), 0);
  });
}
async function handleSession(session) {
  currentUser = session?.user || null;
  if (!currentUser) {
    authView.classList.remove("hidden");
    appView.classList.add("hidden");
    $("logoutBtn").classList.add("hidden");
    return;
  }
  const { data: member, error } = await supabaseClient
    .from("box_members").select("user_id").eq("user_id", currentUser.id).maybeSingle();
  if (error || !member) {
    await supabaseClient.auth.signOut();
    authMessage.textContent = "Tài khoản này chưa được thêm vào hộp quà. Hãy nhờ người tạo hộp quà cấp quyền thành viên.";
    return;
  }
  authView.classList.add("hidden");
  appView.classList.remove("hidden");
  $("logoutBtn").classList.remove("hidden");
  await loadItems();
}
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;
  authMessage.textContent = "đang xử lý...";
  const email = $("emailInput").value.trim();
  const password = $("passwordInput").value;
  let result;
  if (authMode === "signup") {
    result = await supabaseClient.auth.signUp({ email, password });
    if (!result.error) {
      authMessage.textContent = "Đã tạo tài khoản. Nếu Supabase yêu cầu xác minh email, hãy xác minh trước khi đăng nhập.";
      return;
    }
  } else {
    result = await supabaseClient.auth.signInWithPassword({ email, password });
  }
  authMessage.textContent = result.error ? result.error.message : "thành công!";
});
$("logoutBtn").addEventListener("click", async () => { await supabaseClient.auth.signOut(); });

async function loadItems() {
  const { data, error } = await supabaseClient.from("gift_items").select("*").order("created_at", {ascending:false});
  if (error) { toast("Không tải được nội dung: " + error.message); return; }
  currentItems = data || [];
  await renderItems();
}
async function getSignedUrl(path) {
  const { data, error } = await supabaseClient.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
async function renderItems() {
  const filtered = currentFilter === "all" ? currentItems : currentItems.filter(item => item.kind === currentFilter);
  $("itemCount").textContent = `${filtered.length} little thing${filtered.length === 1 ? "" : "s"}`;
  emptyState.classList.toggle("hidden", filtered.length > 0);
  itemsGrid.innerHTML = "";
  for (const item of filtered) {
    let preview = `<div class="item-preview">${item.kind === "letter" ? "✉" : item.kind === "drawing" ? "✎" : "♡"}</div>`;
    if (item.file_path) {
      try {
        const url = await getSignedUrl(item.file_path);
        if (item.kind === "photo" || item.kind === "drawing") preview = `<img class="item-preview" src="${url}" alt="">`;
        else if (item.kind === "video") preview = `<video class="item-preview" src="${url}" controls preload="metadata"></video>`;
        else preview = `<div class="item-preview audio-preview">♫<audio controls preload="none" src="${url}"></audio></div>`;
      } catch (e) { preview = `<div class="item-preview">file unavailable</div>`; }
    }
    const card = document.createElement("article");
    card.className = "item-card";
    card.innerHTML = `${preview}
      <div class="item-info"><span class="item-kind">${escapeHTML(friendlyKind(item.kind))} · ${new Date(item.created_at).toLocaleDateString("vi-VN")}</span>
      <h3>${escapeHTML(item.title)}</h3>
      <p>${escapeHTML((item.caption || item.body || "").slice(0,130))}</p>
      <div class="item-actions"><button data-open="${item.id}">mở xem ↗</button><button data-edit="${item.id}">sửa</button><button data-delete="${item.id}">xóa</button></div></div>`;
    itemsGrid.appendChild(card);
  }
  itemsGrid.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => openItem(b.dataset.open)));
  itemsGrid.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => editItem(b.dataset.edit)));
  itemsGrid.querySelectorAll("[data-delete]").forEach(b => b.addEventListener("click", () => deleteItem(b.dataset.delete)));
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", async () => {
  currentFilter = b.dataset.kind;
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === b));
  await renderItems();
}));

async function uploadBlob(file, kind, title, caption) {
  if (!file) throw new Error("Chưa chọn file.");
  if (file.size > MAX_FILE_BYTES) throw new Error("File vượt quá 50 MB.");
  const path = `shared/${crypto.randomUUID()}-${safeFileName(file.name || `${kind}.bin`)}`;
  const { error: uploadError } = await supabaseClient.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/octet-stream", upsert: false
  });
  if (uploadError) throw uploadError;
  const { error: rowError } = await supabaseClient.from("gift_items").insert({
    kind, title, caption, file_path: path, created_by: currentUser.id
  });
  if (rowError) {
    await supabaseClient.storage.from(BUCKET).remove([path]);
    throw rowError;
  }
}
$("kindInput").addEventListener("change", () => {
  const kind = $("kindInput").value;
  $("fileInput").accept = kind === "photo" ? "image/*" : kind === "video" ? "video/*" : "audio/*";
});
$("uploadForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const kind = $("kindInput").value;
  const file = $("fileInput").files[0];
  const title = $("titleInput").value.trim();
  const caption = $("captionInput").value.trim();
  try {
    toast("đang cất món quà...");
    await uploadBlob(file, kind, title, caption);
    event.target.reset();
    $("fileInput").accept = "image/*";
    await loadItems();
    toast("đã cất vào hộp quà ♡");
  } catch (e) { toast("Chưa tải lên được: " + e.message); }
});

$("letterForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const { error } = await supabaseClient.from("gift_items").insert({
    kind:"letter", title:$("letterTitle").value.trim(), body:$("letterBody").value.trim(), created_by:currentUser.id
  });
  if (error) { toast("Chưa gửi được thư: " + error.message); return; }
  event.target.reset(); await loadItems(); toast("đã gửi một lá thư ♡");
});

async function openItem(id) {
  const item = currentItems.find(x => x.id === id);
  if (!item) return;
  let content = `<span class="item-kind">${escapeHTML(friendlyKind(item.kind))}</span><h2>${escapeHTML(item.title)}</h2>`;
  if (item.body) content += `<p>${escapeHTML(item.body)}</p>`;
  if (item.caption) content += `<p>${escapeHTML(item.caption)}</p>`;
  if (item.file_path) {
    try {
      const url = await getSignedUrl(item.file_path);
      if (item.kind === "photo" || item.kind === "drawing") content += `<img src="${url}" alt="${escapeHTML(item.title)}">`;
      else if (item.kind === "video") content += `<video src="${url}" controls playsinline></video>`;
      else content += `<audio src="${url}" controls></audio>`;
    } catch(e) { content += `<p>Không mở được file. ${escapeHTML(e.message)}</p>`; }
  }
  content += `<p class="tiny-note">được thêm ngày ${new Date(item.created_at).toLocaleString("vi-VN")}</p>`;
  dialogContent.innerHTML = content;
  dialog.showModal();
}
$("closeDialog").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });

async function editItem(id) {
  const item = currentItems.find(x => x.id === id);
  if (!item) return;
  const title = prompt("Sửa tiêu đề:", item.title);
  if (title === null) return;
  const text = item.kind === "letter" ? prompt("Sửa nội dung thư:", item.body || "") : prompt("Sửa lời nhắn:", item.caption || "");
  if (text === null) return;
  const update = item.kind === "letter" ? {title:title.trim(), body:text} : {title:title.trim(), caption:text};
  const { error } = await supabaseClient.from("gift_items").update(update).eq("id", id);
  if (error) { toast("Không sửa được: " + error.message); return; }
  await loadItems(); toast("đã cập nhật ♡");
}
async function deleteItem(id) {
  const item = currentItems.find(x => x.id === id);
  if (!item || !confirm(`Xóa "${item.title}" khỏi hộp quà nha?`)) return;
  const { error } = await supabaseClient.from("gift_items").delete().eq("id", id);
  if (error) { toast("Không xóa được: " + error.message); return; }
  if (item.file_path) {
    const { error: fileError } = await supabaseClient.storage.from(BUCKET).remove([item.file_path]);
    if (fileError) toast("Đã xóa mục nhưng file lưu trữ chưa xóa được.");
  }
  await loadItems(); toast("đã xóa món quà.");
}

/* 
/* Voice recorder: compatible with iPhone Safari and other browsers. */
let recordingStream = null;
let recordingUrl = null;

const recorderControls = document.createElement("div");
recorderControls.className = "composer-card";
recorderControls.style.marginTop = "18px";

recorderControls.innerHTML = `
  <p class="eyebrow">VOICE NOTE</p>
  <h3>ghi âm lời nhắn</h3>
  <label>
    tiêu đề ghi âm
    <input id="recordTitle" maxlength="90" placeholder="một lời nhắn nhỏ...">
  </label>
  <div class="item-actions">
    <button id="startRecord" type="button">● bắt đầu ghi âm</button>
    <button id="stopRecord" type="button" disabled>■ dừng & lưu</button>
  </div>
  <audio id="recordPreview" controls playsinline class="hidden"></audio>
`;

$("uploadForm").parentElement.after(recorderControls);

$("startRecord").addEventListener("click", async () => {
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Trình duyệt không hỗ trợ microphone. Hãy mở website bằng Safari.");
    }

    if (!window.MediaRecorder) {
      throw new Error("Trình duyệt chưa hỗ trợ ghi âm.");
    }

    recordingStream = await navigator.mediaDevices.getUserMedia({
      audio: true
    });

    recordedChunks = [];

    const formats = [
      "audio/mp4",
      "audio/webm;codecs=opus",
      "audio/webm"
    ];

    const supportedType = formats.find(type =>
      MediaRecorder.isTypeSupported(type)
    );

    recorder = supportedType
      ? new MediaRecorder(recordingStream, { mimeType: supportedType })
      : new MediaRecorder(recordingStream);

    recorder.ondataavailable = event => {
      if (event.data && event.data.size > 0) {
        recordedChunks.push(event.data);
      }
    };

    recorder.onerror = event => {
      toast("Lỗi ghi âm: " + (event.error?.message || "Không xác định"));
    };

    recorder.onstop = async () => {
      try {
        const mimeType =
          recorder.mimeType ||
          recordedChunks[0]?.type ||
          "audio/mp4";

        const blob = new Blob(recordedChunks, {
          type: mimeType
        });

        if (!blob.size) {
          throw new Error("Bản ghi trống. Em hãy thử ghi lại nhé.");
        }

        const extension = mimeType.includes("mp4") ? "mp4" : "webm";

        const preview = $("recordPreview");

        if (recordingUrl) {
          URL.revokeObjectURL(recordingUrl);
        }

        recordingUrl = URL.createObjectURL(blob);
        preview.src = recordingUrl;
        preview.classList.remove("hidden");
        preview.load();

        const file = new File(
          [blob],
          `voice-${Date.now()}.${extension}`,
          { type: mimeType }
        );

        await uploadBlob(
          file,
          "voice",
          $("recordTitle").value.trim() || "a little voice note",
          ""
        );

        await loadItems();
        toast("Đã lưu lời nhắn thoại ♡");

      } catch (error) {
        toast("Không lưu được ghi âm: " + error.message);
      } finally {
        recordingStream?.getTracks().forEach(track => track.stop());
        recordingStream = null;

        $("startRecord").disabled = false;
        $("stopRecord").disabled = true;
      }
    };

    recorder.start();

    $("startRecord").disabled = true;
    $("stopRecord").disabled = false;

    toast("Đang ghi âm... nhấn dừng khi xong");

  } catch (error) {
    recordingStream?.getTracks().forEach(track => track.stop());
    recordingStream = null;

    $("startRecord").disabled = false;
    $("stopRecord").disabled = true;

    toast("Không thể ghi âm: " + error.message);
  }
});

$("stopRecord").addEventListener("click", () => {
  if (recorder && recorder.state !== "inactive") {
    recorder.stop();
  }
});

/* Canvas drawing, including touch input. */
const canvas = $("drawingCanvas");
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#fffdf8"; ctx.fillRect(0,0,canvas.width,canvas.height);
let drawing = false, erasing = false, lastPoint = null;
function pointFromEvent(e) {
  const rect = canvas.getBoundingClientRect();
  return {x:(e.clientX-rect.left)*canvas.width/rect.width,y:(e.clientY-rect.top)*canvas.height/rect.height};
}
canvas.addEventListener("pointerdown", e => { drawing=true; lastPoint=pointFromEvent(e); canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", e => {
  if (!drawing) return;
  const p=pointFromEvent(e);
  ctx.beginPath(); ctx.moveTo(lastPoint.x,lastPoint.y); ctx.lineTo(p.x,p.y);
  ctx.lineCap="round"; ctx.lineJoin="round"; ctx.lineWidth=Number($("brushSize").value);
  ctx.strokeStyle=erasing?"#fffdf8":$("brushColor").value; ctx.stroke(); lastPoint=p;
});
canvas.addEventListener("pointerup", () => {drawing=false;lastPoint=null;});
canvas.addEventListener("pointercancel", () => {drawing=false;lastPoint=null;});
$("brushColor").addEventListener("input", () => {erasing=false;$("eraserBtn").textContent="tẩy";});
$("eraserBtn").addEventListener("click", () => {erasing=!erasing;$("eraserBtn").textContent=erasing?"dùng bút":"tẩy";});
$("clearCanvasBtn").addEventListener("click", () => {if(confirm("Xóa toàn bộ tranh nha?")){ctx.fillStyle="#fffdf8";ctx.fillRect(0,0,canvas.width,canvas.height);}});
$("saveDrawingBtn").addEventListener("click", async () => {
  const title=prompt("Đặt tên cho bức vẽ:", "a tiny doodle");
  if(title===null)return;
  canvas.toBlob(async blob => {
    if(!blob){toast("Không tạo được file tranh.");return;}
    const file=new File([blob],`doodle-${Date.now()}.png`,{type:"image/png"});
    try{await uploadBlob(file,"drawing",title.trim()||"a tiny doodle","");await loadItems();toast("đã cất bức vẽ ♡");}
    catch(e){toast("Không lưu được tranh: "+e.message);}
  },"image/png");
});

/* Refresh list when either person changes the shared box. */
let realtimeChannel;
function enableRealtime() {
  if (realtimeChannel) supabaseClient.removeChannel(realtimeChannel);
  realtimeChannel = supabaseClient.channel("gift-items-changes")
    .on("postgres_changes",{event:"*",schema:"public",table:"gift_items"},()=>loadItems())
    .subscribe();
}
const originalHandleSession = handleSession;
const _handleSession = handleSession;
init().then(() => {
  if (supabaseClient) {
    supabaseClient.auth.getSession().then(({data}) => { if(data.session) enableRealtime(); });
    supabaseClient.auth.onAuthStateChange((_e,s) => { if(s) setTimeout(enableRealtime,300); });
  }
});
