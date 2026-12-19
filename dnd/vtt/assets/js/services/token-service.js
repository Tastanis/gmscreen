export async function fetchTokens(endpoint, revision = () => 0) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    let before, library;
    // A folder or token save can finish while the initial read is in flight.
    // Read again under the same deadline. Never replay a save.
    do {
      before = revision();
      const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('Unable to load tokens');
      const payload = await response.json();
      library = payload?.data;
      if (!payload?.success || !(Array.isArray(library) || Array.isArray(library?.items) || Array.isArray(library?.tokens))) {
        throw new Error('Invalid token library response');
      }
    } while (before !== revision());
    return library;
  } finally {
    clearTimeout(timer);
  }
}

export async function createToken(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create-token', ...payload }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to create token');
  }

  return data.data;
}

export async function createTokenFolder(endpoint, name) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'create-folder', name }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to create folder');
  }

  return data.data;
}

export async function updateToken(endpoint, payload) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'update-token', ...payload }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to update token');
  }

  return data.data;
}

export async function deleteToken(endpoint, tokenId) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'delete-token', id: tokenId }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) {
    throw new Error(data.error || 'Unable to delete token');
  }

  return data.data;
}
