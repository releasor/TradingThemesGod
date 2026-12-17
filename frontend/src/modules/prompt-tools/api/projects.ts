import { apiClient } from '@/api/client'

export interface FlowProject {
  id: number
  name: string
  description: string | null
  category: string | null
  tags: string[]
  created_at: string
  updated_at: string
}

export interface FlowFolder {
  id: number
  project_id: number
  parent_id: number | null
  name: string
  sort_order: number
}

export interface FlowRecord {
  id: number
  project_id: number
  folder_id: number | null
  name: string
  description: string | null
  category: string | null
  tags: string[]
  status: string
  sort_order: number
  created_at: string
  updated_at: string
}

export interface FlowEntry {
  id: number
  flow_id: number
  title: string
  body: string
  category: string | null
  tags: string[]
  source: string
  source_item_id: number | null
  source_flow_id: number | null
  note: string | null
  sort_order: number
  created_at: string
  updated_at: string
  linked?: boolean
  node_id?: number | null
}

export interface FlowNode {
  id: number
  flow_id: number
  name: string
  sort_order: number
  prompts: FlowEntry[]
}

export interface SummarySuggestion {
  id: number
  summary_id: number
  title: string
  action: string
  detail: string
  status: string
}

export interface DirectorySummary {
  id: number
  project_id: number
  folder_id: number | null
  content: string
  created_at: string
  truncated?: boolean
  suggestions?: SummarySuggestion[]
}

export interface ProjectTree {
  project: FlowProject
  folders: FlowFolder[]
  flows: FlowRecord[]
  summaries: DirectorySummary[]
}

export interface FlowDetail {
  flow: FlowRecord
  entries: FlowEntry[]
  nodes: FlowNode[]
  copy_note: string
}

export interface PromptMeta {
  title: string
  body: string
  category: string | null
  tags: string[]
  explanation: string
  record_id?: number | null
}

export type SaveDestination = 'library' | 'flow' | 'both' | 'draft'
export type GenerateKind = 'optimize' | 'design' | 'rewrite' | 'styled'

export async function listProjects(): Promise<FlowProject[]> {
  const { data } = await apiClient.get<FlowProject[]>('/prompt/projects')
  return data
}

export async function createProject(input: {
  name: string
  description?: string | null
  category?: string | null
  tags?: string[]
}): Promise<FlowProject> {
  const { data } = await apiClient.post<FlowProject>('/prompt/projects', input)
  return data
}

export async function updateProject(
  id: number,
  input: { name: string; description?: string | null; category?: string | null; tags?: string[] }
): Promise<FlowProject> {
  const { data } = await apiClient.patch<FlowProject>(`/prompt/projects/${id}`, input)
  return data
}

export async function deleteProject(id: number): Promise<void> {
  await apiClient.delete(`/prompt/projects/${id}`)
}

export async function fetchProjectTree(id: number): Promise<ProjectTree> {
  const { data } = await apiClient.get<ProjectTree>(`/prompt/projects/${id}`)
  return data
}

export async function createFolder(
  projectId: number,
  input: { name: string; parent_id?: number | null }
): Promise<FlowFolder> {
  const { data } = await apiClient.post<FlowFolder>(`/prompt/projects/${projectId}/folders`, input)
  return data
}

export async function updateFolder(
  projectId: number,
  folderId: number,
  input: { name?: string; parent_id?: number | null; parent_set?: boolean; sort_order?: number }
): Promise<FlowFolder> {
  const { data } = await apiClient.patch<FlowFolder>(
    `/prompt/projects/${projectId}/folders/${folderId}`,
    input
  )
  return data
}

export async function deleteFolder(projectId: number, folderId: number): Promise<{ folders: number; flows: number }> {
  const { data } = await apiClient.delete<{ folders: number; flows: number }>(
    `/prompt/projects/${projectId}/folders/${folderId}`
  )
  return data
}

export async function createFlow(
  projectId: number,
  input: {
    name: string
    description?: string | null
    category?: string | null
    tags?: string[]
    status?: string
    folder_id?: number | null
  }
): Promise<FlowRecord> {
  const { data } = await apiClient.post<FlowRecord>(`/prompt/projects/${projectId}/flows`, input)
  return data
}

export async function updateFlow(
  flowId: number,
  input: {
    name?: string
    description?: string | null
    category?: string | null
    tags?: string[]
    status?: string
    folder_id?: number | null
    folder_set?: boolean
    sort_order?: number
  }
): Promise<FlowRecord> {
  const { data } = await apiClient.patch<FlowRecord>(`/prompt/flows/${flowId}`, input)
  return data
}

export async function deleteFlow(flowId: number): Promise<void> {
  await apiClient.delete(`/prompt/flows/${flowId}`)
}

export async function duplicateFlow(flowId: number): Promise<FlowRecord> {
  const { data } = await apiClient.post<FlowRecord>(`/prompt/flows/${flowId}/duplicate`)
  return data
}

export async function fetchFlow(flowId: number): Promise<FlowDetail> {
  const { data } = await apiClient.get<FlowDetail>(`/prompt/flows/${flowId}`)
  return data
}

export async function addFlowEntry(
  flowId: number,
  input: { title: string; body: string; category?: string | null; tags?: string[]; note?: string; source?: string; node_id?: number | null }
): Promise<FlowEntry> {
  const { data } = await apiClient.post<FlowEntry>(`/prompt/flows/${flowId}/entries`, input)
  return data
}

export async function updateFlowEntry(
  entryId: number,
  input: { title?: string; body?: string; category?: string | null; tags?: string[]; note?: string | null }
): Promise<FlowEntry> {
  const { data } = await apiClient.patch<FlowEntry>(`/prompt/flows/entries/${entryId}`, input)
  return data
}

export async function deleteFlowEntry(entryId: number): Promise<void> {
  await apiClient.delete(`/prompt/flows/entries/${entryId}`)
}

export async function reorderFlowEntries(flowId: number, orderedIds: number[]): Promise<FlowEntry[]> {
  const { data } = await apiClient.post<FlowEntry[]>(`/prompt/flows/${flowId}/entries/reorder`, {
    ordered_ids: orderedIds,
  })
  return data
}

export async function attachLibraryItems(
  flowId: number,
  itemIds: number[],
  nodeId?: number | null
): Promise<{ added: FlowEntry[]; skipped_ids: number[]; copy_note: string }> {
  const { data } = await apiClient.post(`/prompt/flows/${flowId}/entries/from-library`, {
    item_ids: itemIds,
    node_id: nodeId ?? null,
  })
  return data
}

export async function summarizeDirectory(
  projectId: number,
  folderId: number | null,
  providerId?: number | null
): Promise<DirectorySummary> {
  const path =
    folderId == null
      ? `/prompt/projects/${projectId}/summarize`
      : `/prompt/projects/${projectId}/folders/${folderId}/summarize`
  const { data } = await apiClient.post<DirectorySummary>(path, { provider_id: providerId ?? null })
  return data
}

export async function suggestPromptMeta(input: {
  body: string
  kind?: GenerateKind
  source?: string
  provider_id?: number | null
}): Promise<PromptMeta> {
  const { data } = await apiClient.post<PromptMeta>('/prompt/projects/suggest-meta', input)
  return data
}

export async function generateProjectPrompt(input: {
  kind: GenerateKind
  source: string
  instruction?: string
  category?: string
  tags?: string[]
  provider_id?: number | null
  project_id?: number | null
  flow_id?: number | null
}): Promise<PromptMeta> {
  const { data } = await apiClient.post<PromptMeta>('/prompt/projects/generate', input)
  return data
}

export async function fetchWorkContext(): Promise<{
  project_id: number | null
  flow_id: number | null
  project_name: string | null
  flow_name: string | null
}> {
  const { data } = await apiClient.get('/prompt/context')
  return data
}

export async function saveWorkContext(input: { project_id?: number | null; flow_id?: number | null }) {
  const { data } = await apiClient.put('/prompt/context', input)
  return data
}

export async function fetchFlowRecommendations(flowId: number): Promise<{
  missing: { id: number; title: string; category: string | null; tags: string[]; reason: string }[]
  similar: { id: number; title: string; category: string | null; tags: string[]; reason: string }[]
}> {
  const { data } = await apiClient.get(`/prompt/flows/${flowId}/recommendations`)
  return data
}

export type PromptVersion = { version_no: number; title: string; body: string; created_at: string }

export async function fetchEntryVersions(entryId: number) {
  const { data } = await apiClient.get<PromptVersion[]>(`/prompt/flows/entries/${entryId}/versions`)
  return data
}

export async function fetchItemVersions(itemId: number) {
  const { data } = await apiClient.get<PromptVersion[]>(`/prompt/items/${itemId}/versions`)
  return data
}

export async function acceptSummarySuggestion(id: number) {
  const { data } = await apiClient.post(`/prompt/suggestions/${id}/accept`)
  return data
}

export async function dismissSummarySuggestion(id: number) {
  const { data } = await apiClient.post(`/prompt/suggestions/${id}/dismiss`)
  return data
}

export async function moveTreeItem(
  projectId: number,
  input: {
    kind: 'folder' | 'flow'
    id: number
    parent_id: number | null
    before_kind?: 'folder' | 'flow' | null
    before_id?: number | null
  }
) {
  await apiClient.post(`/prompt/projects/${projectId}/tree-move`, input)
}

export async function createFlowNode(flowId: number, name: string): Promise<FlowNode> {
  const { data } = await apiClient.post<FlowNode>(`/prompt/flows/${flowId}/nodes`, { name })
  return data
}

export async function renameFlowNode(nodeId: number, name: string): Promise<FlowNode> {
  const { data } = await apiClient.patch<FlowNode>(`/prompt/flows/nodes/${nodeId}`, { name })
  return data
}

export async function deleteFlowNode(nodeId: number): Promise<void> {
  await apiClient.delete(`/prompt/flows/nodes/${nodeId}`)
}

export async function reorderFlowNodes(flowId: number, orderedIds: number[]): Promise<FlowNode[]> {
  const { data } = await apiClient.post<FlowNode[]>(`/prompt/flows/${flowId}/nodes/reorder`, {
    ordered_ids: orderedIds,
  })
  return data
}

export async function saveGeneratedPrompt(input: {
  title: string
  body: string
  category?: string | null
  tags?: string[]
  explanation?: string
  destination: SaveDestination
  kind?: GenerateKind
  source_text?: string
  project_id?: number | null
  flow_id?: number | null
  node_id?: number | null
}): Promise<{ destination: SaveDestination; library_item_id: number | null; entry_id: number | null; record_id: number; title: string }> {
  const { data } = await apiClient.post('/prompt/projects/save-prompt', input)
  return data
}
