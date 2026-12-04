export type ContentStatus = "published" | "draft"

export type ContentCourse = {
  id: string
  organizationId: string
  title: string
  description: string
  status: ContentStatus
  cover?: string
}

export type ContentHouseBanner = {
  image: string
  title: string
  subtitle: string
  courseId: string
}

export const CONTENT_HOUSE_BANNERS: Record<string, ContentHouseBanner> = {}

export type ContentFolder = {
  id: string
  courseId: string
  title: string
  status: ContentStatus
}

export type ContentPage = {
  id: string
  courseId: string
  folderId: string | null
  title: string
  body: string
  status: ContentStatus
}

export type ContentTask = {
  id: string
  folderId: string
  title: string
}

export type ContentTaskDone = {
  taskId: string
  userId: string
}

export type ContentQuestion = {
  id: string
  pageId: string
  authorId: string
  authorName: string
  authorAvatar: string
  authorPhoto?: string
  body: string
  createdAt: string
}

// Content has no backend yet: every list here is empty until one does.
export const CONTENT_COURSES: ContentCourse[] = []

export const CONTENT_FOLDERS: ContentFolder[] = []

export const CONTENT_PAGES: ContentPage[] = []

export const CONTENT_TASKS: ContentTask[] = []

export const CONTENT_TASK_DONE: ContentTaskDone[] = []

export const CONTENT_QUESTIONS: ContentQuestion[] = []
