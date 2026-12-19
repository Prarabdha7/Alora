export type PostOfficeNote = {
  id: string
  category: 'help' | 'kind' | 'letter' | 'wish' | 'thanks' | 'offer'
  message: string
  author: string
  date: string
  likes: number
  liked?: boolean
  replies: string[]
  authorVerified?: boolean
}

type NotePayload = Pick<PostOfficeNote, 'category' | 'message' | 'author'> & { board: 'postoffice' | 'community' }

const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
export const postOfficeApiEnabled = Boolean(apiBase)

async function request<T>(path: string, init?: RequestInit, idToken?: string): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (idToken) headers.Authorization = idToken
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: { ...headers, ...init?.headers },
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data?.error?.message || `Post Office request failed (${response.status}).`)
  }
  return data as T
}

export async function fetchPostOfficeNotes(category?: string, board: 'postoffice' | 'community' = 'postoffice') {
  const query = new URLSearchParams()
  query.set('board', board)
  if (category && category !== 'all') query.set('category', category)
  const suffix = `?${query.toString()}`
  const data = await request<{ notes: PostOfficeNote[] }>(`/notes${suffix}`)
  return data.notes
}

export async function createPostOfficeNote(note: NotePayload, idToken: string) {
  const publicNote = note.board === 'postoffice' && ['kind', 'letter', 'wish', 'thanks'].includes(note.category)
  const path = publicNote ? '/notes/anonymous' : '/notes'
  const data = await request<{ note: PostOfficeNote }>(path, { method: 'POST', body: JSON.stringify(note) }, idToken)
  return data.note
}

export async function likePostOfficeNote(noteId: string, idToken: string) {
  const data = await request<{ note: PostOfficeNote }>(`/notes/${encodeURIComponent(noteId)}/likes`, {
    method: 'POST', body: JSON.stringify({}),
  }, idToken)
  return data.note
}

export async function replyToPostOfficeNote(noteId: string, author: string, message: string, idToken: string, requiresSignIn: boolean) {
  const route = requiresSignIn ? 'replies' : 'public-replies'
  const data = await request<{ note: PostOfficeNote }>(`/notes/${encodeURIComponent(noteId)}/${route}`, {
    method: 'POST', body: JSON.stringify({ author, message }),
  }, idToken)
  return data.note
}
