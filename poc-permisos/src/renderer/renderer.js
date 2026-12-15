// Renderer: minimal chat plus an RPG-style permission dialog.
const log = document.getElementById('log');
const composer = document.getElementById('composer');
const promptInput = document.getElementById('promptInput');
const modeSelect = document.getElementById('modeSelect');
const cwdBar = document.getElementById('cwdBar');
const dialog = document.getElementById('permissionDialog');
const permissionTool = document.getElementById('permissionTool');
const permissionReason = document.getElementById('permissionReason');
const permissionInput = document.getElementById('permissionInput');

const permissionQueue = [];
let activePermission = null;

function addEntry(kind, text) {
  const entry = document.createElement('div');
  entry.className = `entry ${kind}`;
  entry.textContent = text;
  log.appendChild(entry);
  log.scrollTop = log.scrollHeight;
}

function describeToolInput(toolName, input) {
  if (toolName === 'Bash') return input.command ?? '';
  if (input.file_path) return input.file_path + (input.content ? `\n\n${String(input.content).slice(0, 800)}` : '');
  return JSON.stringify(input, null, 2);
}

function showNextPermission() {
  activePermission = permissionQueue.shift() ?? null;
  if (!activePermission) {
    dialog.classList.add('hidden');
    return;
  }
  const { toolName, input, decisionReason, blockedPath, suggestions } = activePermission;
  permissionTool.textContent = `Herramienta: ${toolName}`;
  permissionReason.textContent = [decisionReason, blockedPath && `Ruta: ${blockedPath}`].filter(Boolean).join(' · ');
  permissionInput.textContent = describeToolInput(toolName, input);
  document.getElementById('allowAlwaysButton').disabled = !suggestions?.length;
  dialog.classList.remove('hidden');
}

async function answer(result, label) {
  if (!activePermission) return;
  const { id, toolName } = activePermission;
  await window.office.answerPermission(id, result);
  addEntry(result.behavior === 'allow' ? 'system' : 'denied', `${label}: ${toolName}`);
  showNextPermission();
}

document.getElementById('allowButton').onclick = () =>
  answer({ behavior: 'allow', updatedInput: activePermission.input }, 'Permitido una vez');
document.getElementById('allowAlwaysButton').onclick = () =>
  answer(
    { behavior: 'allow', updatedInput: activePermission.input, updatedPermissions: activePermission.suggestions },
    'Permitido y recordado',
  );
document.getElementById('denyButton').onclick = () =>
  answer({ behavior: 'deny', message: 'The user denied this action from Office.' }, 'Negado');

composer.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = promptInput.value.trim();
  if (!text) return;
  addEntry('user', text);
  window.office.sendMessage(text);
  promptInput.value = '';
});

modeSelect.onchange = async () => {
  await window.office.setPermissionMode(modeSelect.value);
  addEntry('system', `Modo de permisos: ${modeSelect.value}`);
};
document.getElementById('interruptButton').onclick = () => window.office.interrupt();
document.getElementById('restartButton').onclick = () => {
  log.replaceChildren();
  window.office.restartSession(modeSelect.value);
};
document.getElementById('folderButton').onclick = async () => {
  const folder = await window.office.chooseFolder();
  if (folder) log.replaceChildren();
};

window.office.onSessionStarted(({ cwd, permissionMode }) => {
  cwdBar.textContent = `Carpeta: ${cwd}`;
  modeSelect.value = permissionMode;
  permissionQueue.length = 0;
  activePermission = null;
  dialog.classList.add('hidden');
});

window.office.onPermissionRequest((request) => {
  permissionQueue.push(request);
  if (!activePermission) showNextPermission();
});

window.office.onAgentMessage((message) => {
  switch (message.type) {
    case 'system':
      if (message.subtype === 'init') addEntry('system', `Sesión lista · modelo ${message.model} · modo ${message.permissionMode}`);
      break;
    case 'assistant':
      for (const block of message.message.content) {
        if (block.type === 'text' && block.text.trim()) addEntry('assistant', block.text);
        if (block.type === 'tool_use') addEntry('tool', `▶ ${block.name}`);
      }
      break;
    case 'result':
      for (const denial of message.permission_denials ?? []) addEntry('denied', `✕ Bloqueado: ${denial.tool_name}`);
      addEntry('system', `Turno terminado (${message.subtype})`);
      break;
    case 'office_error':
      addEntry('error', `Error: ${message.error}`);
      break;
  }
});
