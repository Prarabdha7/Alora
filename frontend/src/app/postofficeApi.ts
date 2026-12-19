export type PostOfficeNote = {
  id: string
  category: 'help' | 'kind' | 'letter' | 'wish' | 'thanks'
  message: string
  author: string
  date: string
  likes: number
  liked?: boolean
  replies: string[]
}

type NotePayload = Pick<PostOfficeNote, 'category' | 'message' | 'author'>

const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export const postOfficeApiEnabled = Boolean(apiBase)

export function getPostOfficeVisitorId() {
  const key = 'alora-postoffice-visitor'
  try {
    const saved = window.localStorage.getItem(key)
    if (saved) return saved
    const id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`
    window.localStorage.setItem(key, id)
    return id
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data?.error?.message || `Post Office request failed (${response.status}).`)
  }
  return data as T
}

export async function fetchPostOfficeNotes(viewerId: string, category?: string) {
  const query = new URLSearchParams({ viewerId })
  if (category && category !== 'all') query.set('category', category)
  const data = await request<{ notes: PostOfficeNote[] }>(`/notes?${query.toString()}`)
  return data.notes
}

export async function createPostOfficeNote(note: NotePayload) {
  const data = await request<{ note: PostOfficeNote }>('/notes', { method: 'POST', body: JSON.stringify(note) })
  return data.note
}

export async function likePostOfficeNote(noteId: string, viewerId: string) {
  const data = await request<{ note: PostOfficeNote }>(`/notes/${encodeURIComponent(noteId)}/likes`, {
    method: 'POST', body: JSON.stringify({ viewerId }),
  })
  return data.note
}

export async function replyToPostOfficeNote(noteId: string, author: string, message: string) {
  const data = await request<{ note: PostOfficeNote }>(`/notes/${encodeURIComponent(noteId)}/replies`, {
    method: 'POST', body: JSON.stringify({ author, message }),
  })
  return data.note
}
