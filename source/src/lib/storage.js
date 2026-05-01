const BACKUP_KEY = 'contrl-schedule-backup';

const sanitizeFilename = (name) => {
  if (!name) return 'schedule';
  return String(name).replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || 'schedule';
};

const isValidProject = (obj) =>
  obj &&
  typeof obj === 'object' &&
  Array.isArray(obj.items) &&
  Array.isArray(obj.dependencies);

export function saveProject(project) {
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sanitizeFilename(project?.meta?.name || project?.name)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function openProject() {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('focus', onFocus);
      if (input.parentNode) input.parentNode.removeChild(input);
    };
    const settle = (fn) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn();
    };

    const onFocus = () => {
      setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          settle(() => resolve(null));
        }
      }, 300);
    };

    input.onchange = () => {
      const file = input.files && input.files[0];
      if (!file) {
        settle(() => resolve(null));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!isValidProject(parsed)) {
            settle(() => reject(new Error('Invalid project file: missing items[] or dependencies[].')));
            return;
          }
          settle(() => resolve(parsed));
        } catch (err) {
          settle(() => reject(new Error('Failed to parse JSON: ' + err.message)));
        }
      };
      reader.onerror = () => {
        settle(() => reject(new Error('Failed to read file.')));
      };
      reader.readAsText(file);
    };

    window.addEventListener('focus', onFocus);
    document.body.appendChild(input);
    input.click();
  });
}

export function autoBackup(project) {
  try {
    localStorage.setItem(BACKUP_KEY, JSON.stringify(project));
    return true;
  } catch (err) {
    console.warn('autoBackup failed (likely quota):', err.message);
    return false;
  }
}

export function restoreBackup() {
  try {
    const raw = localStorage.getItem(BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidProject(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearBackup() {
  try {
    localStorage.removeItem(BACKUP_KEY);
  } catch {
    // ignore
  }
}
