import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { TextFontIcon } from '@hugeicons/core-free-icons'

import '@/components/react-bits/GlideSelect/GlideSelect.css'

import { useToastContext } from '@/App'
import BranchedMenu from '@/components/react-bits/BranchedMenu/BranchedMenu'
import FadeContent from '@/components/react-bits/FadeContent/FadeContent'
import { FloatingGlass } from '@/components/react-bits/GlassSurface/FloatingGlass'
import { ScrollEdges } from '@/components/react-bits/GradualBlur/GradualBlur'
import TextType from '@/components/react-bits/TextType/TextType'
import WarmTooltip, { WarmTooltipGroup } from '@/components/react-bits/WarmTooltip/WarmTooltip'
import Stepper, { Step } from '@/components/react-bits/Stepper/Stepper'
import { DockMenu, dockMenuTokens, type DockMenuItem } from '@/components/react-bits/DockMenu/DockMenu'
import FolderFloat, { type FolderFloatItem } from '@/components/react-bits/FolderFloat/FolderFloat'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import {
  addFlowEntry,
  attachLibraryItems,
  createFlow,
  createFlowNode,
  createProject,
  deleteFlowEntry,
  deleteFlowNode,
  deleteProject,
  fetchFlow,
  fetchProjectTree,
  listProjects,
  renameFlowNode,
  reorderFlowNodes,
  saveWorkContext,
  updateFlowEntry,
  updateProject,
  type FlowDetail,
  type FlowNode,
  type FlowProject,
  type FlowRecord,
  type ProjectTree,
} from '@/modules/prompt-tools/api/projects'
import { listPromptItems, type PromptItem } from '@/modules/prompt-tools/api/library'
import { writeFlowTarget } from '@/modules/prompt-tools/flowTarget'
import { ConfirmDialog, type ConfirmRequest } from '@/modules/prompt-tools/components/ConfirmDialog'
import { btnDanger, btnGhost, btnPrimary } from '@/modules/prompt-tools/ui'

const swarmBox =
  'w-full rounded-xl border border-border bg-transparent px-3 py-2 text-[15px] leading-6 text-foreground outline-none placeholder:text-muted-foreground focus:border-ring focus:ring-4 focus:ring-ring/15'

function errorText(error: unknown, fallback: string) {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail
  return typeof detail === 'string' ? detail : fallback
}

function sortedFlows(tree: ProjectTree | undefined) {
  return [...(tree?.flows ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
}

function sortedNodes(detail: FlowDetail | undefined) {
  return [...(detail?.nodes ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
}

function folderItems(tree: ProjectTree | undefined, details: Map<number, FlowDetail>): FolderFloatItem[] {
  const items: FolderFloatItem[] = []
  for (const flow of sortedFlows(tree)) {
    for (const node of sortedNodes(details.get(flow.id))) {
      items.push({ label: node.name, value: `${flow.id}:${node.id}` })
    }
  }
  return items.length > 0 ? items : [{ label: '暂无节点', value: '' }]
}

function nodeCount(items: FolderFloatItem[]) {
  return items.filter((item) => typeof item !== 'string' && item.value.split(':')[1]).length
}

export function FlowsPage() {
  const toast = useToastContext()
  const queryClient = useQueryClient()
  const theme = useListTheme()
  const [params, setParams] = useSearchParams()
  const projectId = Number(params.get('project')) || null
  const [openNodeId, setOpenNodeId] = useState<number | null>(null)
  const [selectedPromptId, setSelectedPromptId] = useState<number | null>(null)
  const [importNodeId, setImportNodeId] = useState<number | null>(null)
  const [actionMenu, setActionMenu] = useState<ActionMenu>(null)
  const [renamingId, setRenamingId] = useState<number | null>(null)
  const renameLock = useRef(false)
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null)
  const confirmAction = useRef<(() => void) | null>(null)
  const [menuName, setMenuName] = useState('')
  const [menuBody, setMenuBody] = useState('')
  const menuPress = useRef(false)
  const [projectEditorOpen, setProjectEditorOpen] = useState(false)
  const [projectStep, setProjectStep] = useState(1)
  const [projectForm, setProjectForm] = useState({ name: '', description: '' })

  const projectsQuery = useQuery({ queryKey: ['flow-projects'], queryFn: listProjects })
  const projects = projectsQuery.data ?? []
  const treeQueries = useQueries({
    queries: projects.map((project) => ({
      queryKey: ['flow-project', project.id] as const,
      queryFn: () => fetchProjectTree(project.id),
    })),
  })
  const trees = new Map<number, ProjectTree>()
  treeQueries.forEach((query, index) => {
    const project = projects[index]
    if (project && query.data) trees.set(project.id, query.data)
  })
  const flowIds = [...trees.values()]
    .flatMap((tree) => tree.flows.map((flow) => flow.id))
    .sort((a, b) => a - b)
  const detailQueries = useQueries({
    queries: flowIds.map((id) => ({
      queryKey: ['flow-detail', id] as const,
      queryFn: () => fetchFlow(id),
    })),
  })
  const details = new Map<number, FlowDetail>()
  detailQueries.forEach((query, index) => {
    const id = flowIds[index]
    if (id && query.data) details.set(id, query.data)
  })

  const libraryQuery = useQuery({
    queryKey: ['prompt-items'],
    queryFn: () => listPromptItems(),
    enabled: projectId != null,
  })

  const activeTree = projectId != null ? trees.get(projectId) : undefined
  const activeProject = activeTree?.project ?? projects.find((item) => item.id === projectId)
  const flows = sortedFlows(activeTree)
  const nodes = flows.flatMap((flow) => sortedNodes(details.get(flow.id)))
  const nodesReady = flows.every((flow) => details.has(flow.id))
  const openNode = nodes.find((node) => node.id === openNodeId) ?? null
  const menuNode = nodes.find((node) => node.id === actionMenu?.nodeId) ?? null
  const selectedPrompt = openNode?.prompts.find((item) => item.id === selectedPromptId) ?? null

  const busy = useMutation({
    mutationFn: async (task: () => Promise<void>) => task(),
    onError: (error: unknown) => toast.error(errorText(error, '操作失败')),
  })

  function remember(project: FlowProject, flow: FlowRecord, nodeId: number | null, nodeName: string | null) {
    writeFlowTarget({
      projectId: project.id,
      projectName: project.name,
      flowId: flow.id,
      flowName: flow.name,
      nodeId,
      nodeName,
    })
    void saveWorkContext({ project_id: project.id, flow_id: flow.id }).catch(() => undefined)
  }

  function openProject(project: FlowProject) {
    setOpenNodeId(null)
    setSelectedPromptId(null)
    setParams({ project: String(project.id) })
    const flow = sortedFlows(trees.get(project.id))[0]
    if (flow) remember(project, flow, null, null)
  }

  function openPill(project: FlowProject, value: string, label: string) {
    const [flowRaw, nodeRaw] = value.split(':')
    const nextFlowId = Number(flowRaw)
    if (!nextFlowId) return
    const flow = trees.get(project.id)?.flows.find((item) => item.id === nextFlowId)
    if (!flow) return
    const nodeId = nodeRaw ? Number(nodeRaw) : null
    setOpenNodeId(nodeId || null)
    setSelectedPromptId(null)
    setParams({ project: String(project.id), flow: String(flow.id) })
    remember(project, flow, nodeId || null, nodeId ? label : null)
  }

  async function refreshProject(id: number) {
    await queryClient.invalidateQueries({ queryKey: ['flow-project', id] })
    await queryClient.invalidateQueries({ queryKey: ['flow-projects'] })
  }

  async function containerFlow(project: FlowProject) {
    const existing = sortedFlows(trees.get(project.id))[0]
    if (existing) return existing
    const created = await createFlow(project.id, { name: project.name, folder_id: null })
    await refreshProject(project.id)
    return created
  }

  useEffect(() => {
    if (!actionMenu) return
    const onDown = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Element && (target.closest('[data-dock-menu]') || target.closest('[data-node-tools]'))) return
      setActionMenu(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [actionMenu])

  function openActions(nodeId: number | null, mode: 'actions' | 'create' | 'prompt' | 'project' | 'project-edit', target: HTMLElement, name: string) {
    const rect = target.getBoundingClientRect()
    setImportNodeId(null)
    setMenuName(name)
    setMenuBody('')
    setActionMenu({ nodeId, mode, edge: { left: rect.left, right: rect.right, top: rect.top } })
  }

  function submitNodeName() {
    const next = menuName.trim()
    const mode = actionMenu?.mode
    if (!next || mode !== 'create' || !activeProject) return
    const project = activeProject
    void busy.mutateAsync(async () => {
      const flow = await containerFlow(project)
      const created = await createFlowNode(flow.id, next)
      setOpenNodeId(created.id)
      setParams({ project: String(project.id), flow: String(flow.id) })
      remember(project, flow, created.id, created.name)
      await queryClient.invalidateQueries({ queryKey: ['flow-detail', flow.id] })
      toast.success('已新增节点')
    }).finally(() => setActionMenu(null))
  }

  function submitPrompt() {
    const node = menuNode
    const title = menuName.trim()
    const body = menuBody.trim()
    if (!node || !title || !body) return
    void busy.mutateAsync(async () => {
      const created = await addFlowEntry(node.flow_id, { title, body, node_id: node.id, source: 'manual' })
      setOpenNodeId(node.id)
      setSelectedPromptId(created.id)
      const flow = flows.find((item) => item.id === node.flow_id)
      if (flow && activeProject) {
        setParams({ project: String(activeProject.id), flow: String(flow.id) })
        remember(activeProject, flow, node.id, node.name)
      }
      await queryClient.invalidateQueries({ queryKey: ['flow-detail', node.flow_id] })
      await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
      toast.success('已新增 Prompt')
    }).finally(() => setActionMenu(null))
  }

  function askConfirm(request: ConfirmRequest, action: () => void) {
    confirmAction.current = action
    setConfirm(request)
    setActionMenu(null)
  }

  function deleteMenuNode() {
    const node = menuNode
    if (!node) return
    askConfirm(
      {
        title: `删除节点「${node.name}」？`,
        body: `其中 ${node.prompts.length} 条 Prompt 会从节点中移除。库中原文保留。`,
        confirmLabel: '删除',
        cancelLabel: '取消',
        destructive: true,
      },
      () => {
        void deleteFlowNode(node.id)
          .then(async () => {
            if (openNodeId === node.id) {
              setOpenNodeId(null)
              setSelectedPromptId(null)
            }
            await queryClient.invalidateQueries({ queryKey: ['flow-detail', node.flow_id] })
            toast.success('节点已删除')
          })
          .catch((error: unknown) => toast.error(errorText(error, '删除失败')))
      },
    )
  }

  function reorderNodes(from: number, to: number) {
    const source = nodes[from]
    const target = nodes[to]
    if (!source || !target || source.flow_id !== target.flow_id) return
    const siblings = nodes.filter((item) => item.flow_id === source.flow_id)
    const fromIndex = siblings.findIndex((item) => item.id === source.id)
    const toIndex = siblings.findIndex((item) => item.id === target.id)
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return
    const ids = siblings.map((item) => item.id)
    const [moved] = ids.splice(fromIndex, 1)
    ids.splice(toIndex, 0, moved)
    void busy.mutateAsync(async () => {
      await reorderFlowNodes(source.flow_id, ids)
      await queryClient.invalidateQueries({ queryKey: ['flow-detail', source.flow_id] })
    })
  }

  function submitProjectEdit() {
    if (!activeProject || !menuName.trim()) return
    const project = activeProject
    const name = menuName.trim()
    const description = menuBody.trim() || null
    void busy.mutateAsync(async () => {
      await updateProject(project.id, { name, description, category: project.category, tags: project.tags })
      await refreshProject(project.id)
      toast.success('项目已更新')
    }).finally(() => setActionMenu(null))
  }

  const actionRows: DockMenuItem[] =
    actionMenu?.mode === 'project'
      ? [
          {
            label: '编辑…',
            onClick: () => {
              if (!activeProject) return
              setMenuName(activeProject.name)
              setMenuBody(activeProject.description ?? '')
              setActionMenu((current) => (current ? { ...current, mode: 'project-edit' } : current))
            },
          },
          {
            label: '删除项目',
            onClick: () => {
              if (!activeProject) return
              const project = activeProject
              askConfirm(
                {
                  title: `删除项目「${project.name}」？`,
                  body: '其中的节点会一起删除。库中的 Prompt 仍会保留。',
                  confirmLabel: '删除',
                  cancelLabel: '取消',
                  destructive: true,
                },
                () => {
                  void busy.mutateAsync(async () => {
                    await deleteProject(project.id)
                    setParams({})
                    await refreshProject(project.id)
                    toast.success('项目已删除')
                  })
                },
              )
            },
          },
        ]
      : actionMenu?.mode === 'project-edit'
        ? [{ label: '保存', disabled: !menuName.trim() || busy.isPending, onClick: submitProjectEdit }]
        : actionMenu?.mode === 'actions'
      ? [
          {
            label: '重命名',
            shortcut: 'F2',
            onClick: () => {
              const node = menuNode
              if (!node) return
              renameLock.current = false
              setMenuName(node.name)
              setRenamingId(node.id)
              setActionMenu(null)
            },
          },
          { label: '删除节点', onClick: deleteMenuNode },
          { separator: true },
          {
            label: '新增 Prompt…',
            onClick: () => {
              setMenuName('')
              setMenuBody('')
              setActionMenu((current) => (current ? { ...current, mode: 'prompt' } : current))
            },
          },
        ]
      : actionMenu?.mode === 'prompt'
        ? [{ label: '添加', disabled: !menuName.trim() || !menuBody.trim(), onClick: submitPrompt }]
        : []

  function commitRename() {
    if (renameLock.current) return
    renameLock.current = true
    const id = renamingId
    const next = menuName.trim()
    const node = nodes.find((item) => item.id === id)
    setRenamingId(null)
    if (!node || !next || next === node.name) return
    void renameFlowNode(node.id, next)
      .then(async () => {
        await queryClient.invalidateQueries({ queryKey: ['flow-detail', node.flow_id] })
        const flow = flows.find((item) => item.id === node.flow_id)
        if (flow && activeProject) remember(activeProject, flow, node.id, next)
        toast.success('节点已重命名')
      })
      .catch((error: unknown) => toast.error(errorText(error, '重命名失败')))
  }

  function cancelRename() {
    renameLock.current = true
    setRenamingId(null)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"], [data-dock-menu]')) return
      if (!openNode) return
      if (event.key === 'F2' && !event.altKey && !event.metaKey && !event.ctrlKey) {
        event.preventDefault()
        renameLock.current = false
        setMenuName(openNode.name)
        setRenamingId(openNode.id)
        return
      }
      if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      event.preventDefault()
      const index = nodes.findIndex((node) => node.id === openNode.id)
      if (index < 0) return
      reorderNodes(index, event.key === 'ArrowUp' ? index - 1 : index + 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nodes, openNode])

  const menuColor = theme === 'dark' ? '#f5f5f5' : '#1d1d1f'
  const lineColor = theme === 'dark' ? '#3f3f46' : '#d4d4d8'

  return (
    <div className="flex h-full min-h-0 flex-col">
      {projectId == null || !activeProject ? (
        <>
          <div className="flex items-center gap-3 px-6 py-4">
            <h2 className="text-sm font-medium">项目</h2>
            <button
              type="button"
              className={`${btnPrimary} ml-auto`}
              onClick={() => {
                setProjectForm({ name: '', description: '' })
                setProjectStep(1)
                setProjectEditorOpen(true)
              }}
            >
              <Plus className="mr-1 inline h-4 w-4" />
              新建项目
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-16">
            {projectsQuery.isLoading ? <p className="text-sm text-muted-foreground">加载中…</p> : null}
            {projects.length === 0 && !projectsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">
                <TextType as="span" text="还没有项目。点右边的新建项目。" loop={false} showCursor={false} typingSpeed={28} />
              </p>
            ) : null}
            <div className="grid justify-items-center gap-x-8 gap-y-56 pt-64 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => {
                const items = folderItems(trees.get(project.id), details)
                const count = nodeCount(items)
                return (
                  <div key={project.id} className="relative z-0 hover:z-30">
                    <FolderFloat
                      items={items}
                      label={project.name}
                      sublabel={project.description?.trim() || (count > 0 ? `${count} 个节点` : '暂无节点')}
                      trigger="hover"
                      closeOnSelect
                      physics
                      drift={0.5}
                      width={188}
                      height={136}
                      spread={150}
                      onFolderClick={() => openProject(project)}
                      onSelect={(value, index) => {
                        const item = items[index]
                        const label = typeof item === 'string' ? item : item.label
                        openPill(project, value, label)
                      }}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3 px-6 py-4">
            <button type="button" className={btnGhost} onClick={() => setParams({})}>
              全部项目
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-medium">{activeProject.name}</h2>
              {activeProject.description?.trim() ? (
                <p className="truncate text-[13px] text-muted-foreground">{activeProject.description.trim()}</p>
              ) : null}
            </div>
            <WarmTooltipGroup>
            <div className="flex shrink-0 items-center gap-3 min-[1024px]:gap-2" style={{ '--bm-ink': menuColor } as CSSProperties}>
              <WarmTooltip content="新增节点" side="bottom" surfaceColor={theme === 'dark' ? '#2a2a2e' : '#f5f5f7'} inkColor={theme === 'dark' ? '#f5f5f5' : '#1d1d1f'}>
              <button
                type="button"
                className="branched-menu__add"
                data-node-tools=""
                aria-label="新增节点"
                disabled={busy.isPending}
                onClick={(event) => {
                  if (actionMenu?.mode === 'create' && actionMenu.nodeId == null) {
                    setActionMenu(null)
                    return
                  }
                  openActions(null, 'create', event.currentTarget, '')
                }}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M7 2v10M2 7h10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
              </WarmTooltip>
              <WarmTooltip content="项目菜单" side="bottom" surfaceColor={theme === 'dark' ? '#2a2a2e' : '#f5f5f7'} inkColor={theme === 'dark' ? '#f5f5f5' : '#1d1d1f'}>
              <button
                type="button"
                className="branched-menu__add"
                data-node-tools=""
                aria-label="项目菜单"
                aria-haspopup="menu"
                aria-expanded={actionMenu?.mode === 'project' || actionMenu?.mode === 'project-edit'}
                onClick={(event) => {
                  event.stopPropagation()
                  if (actionMenu?.mode === 'project' || actionMenu?.mode === 'project-edit') {
                    setActionMenu(null)
                    return
                  }
                  openActions(null, 'project', event.currentTarget, activeProject.name)
                }}
              >
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M2 3.5h10M2 7h10M2 10.5h10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                </svg>
              </button>
              </WarmTooltip>
            </div>
            </WarmTooltipGroup>
          </div>
          <FadeContent key={activeProject.id} className="flex min-h-0 flex-1 flex-col overflow-hidden px-6 py-2" effect="fade" trigger="mount" once duration={0.28} ease="power2.out">
              {!trees.has(activeProject.id) || !nodesReady ? (
                <p className="pt-8 text-sm text-muted-foreground">加载中…</p>
              ) : nodes.length === 0 ? (
                <p className="pt-8 text-sm text-muted-foreground">
                  <TextType as="span" text="这个项目还没有节点。点右上角的加号新增节点。" loop={false} showCursor={false} typingSpeed={28} />
                </p>
              ) : (
                <div className="flex min-h-0 w-full flex-1 flex-col gap-6 min-[1024px]:flex-row">
                  <div className="relative min-h-0 w-full flex-1 min-[1024px]:w-[420px] min-[1024px]:flex-none">
                  <div className="prompt-scroll h-full min-h-0">
                  <BranchedMenu
                    key={activeProject.id}
                    items={nodes.map((node) => ({
                      label: node.name,
                      value: `node:${node.id}`,
                      children: node.prompts.length
                        ? node.prompts.map((prompt) => ({
                            value: `prompt:${prompt.id}`,
                            label: prompt.title,
                            icon: TextFontIcon,
                          }))
                        : [{ value: `empty:${node.id}`, label: '暂无 Prompt' }],
                    }))}
                    defaultOpen={openNode ? Math.max(0, nodes.findIndex((node) => node.id === openNode.id)) : -1}
                    defaultActive={selectedPromptId ? `prompt:${selectedPromptId}` : ''}
                    width={420}
                    editingIndex={nodes.findIndex((node) => node.id === renamingId)}
                    editingValue={menuName}
                    onEditingChange={setMenuName}
                    onEditingCommit={commitRename}
                    onEditingCancel={cancelRename}
                    color={menuColor}
                    accentColor={menuColor}
                    lineColor={lineColor}
                    onToggle={(index, open) => {
                      const node = nodes[index]
                      const flow = flows.find((item) => item.id === node?.flow_id)
                      if (!node || !flow) return
                      if (open) {
                        setOpenNodeId(node.id)
                        setParams({ project: String(activeProject.id), flow: String(flow.id) })
                        remember(activeProject, flow, node.id, node.name)
                      } else if (openNodeId === node.id) {
                        setOpenNodeId(null)
                        remember(activeProject, flow, null, null)
                      }
                    }}
                    renderAdd={(index) => {
                      const node = nodes[index]
                      if (!node) return null
                      return (
                        <NodeImportMenu
                          node={node}
                          library={libraryQuery.data ?? []}
                          open={importNodeId === node.id}
                          pending={busy.isPending}
                          theme={theme}
                          onOpenChange={(next) => {
                            setActionMenu(null)
                            setImportNodeId(next ? node.id : null)
                          }}
                          onPick={(itemId) => {
                            const project = activeProject
                            const owner = node
                            void busy.mutateAsync(async () => {
                              const flow = flows.find((item) => item.id === owner.flow_id) ?? (await containerFlow(project))
                              await attachLibraryItems(flow.id, [itemId], owner.id)
                              await queryClient.invalidateQueries({ queryKey: ['flow-detail', flow.id] })
                              await queryClient.invalidateQueries({ queryKey: ['prompt-items'] })
                              setImportNodeId(null)
                              setOpenNodeId(owner.id)
                              setParams({ project: String(project.id), flow: String(flow.id) })
                              remember(project, flow, owner.id, owner.name)
                              toast.success('已导入到这个节点')
                            })
                          }}
                        />
                      )
                    }}
                    renderMenu={(index) => {
                      const node = nodes[index]
                      if (!node) return null
                      const opened = actionMenu?.nodeId === node.id
                      return (
                        <WarmTooltip content={`${node.name}的菜单`} side="right" surfaceColor={theme === 'dark' ? '#2a2a2e' : '#f5f5f7'} inkColor={theme === 'dark' ? '#f5f5f5' : '#1d1d1f'}>
                        <button
                          type="button"
                          className="branched-menu__add"
                          data-node-tools=""
                          aria-label={`${node.name}的菜单`}
                          aria-haspopup="menu"
                          aria-expanded={opened}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (opened) {
                              setActionMenu(null)
                              return
                            }
                            openActions(node.id, 'actions', event.currentTarget, node.name)
                          }}
                        >
                          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                            <path d="M2 3.5h10M2 7h10M2 10.5h10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                          </svg>
                        </button>
                        </WarmTooltip>
                      )
                    }}
                    onReorder={reorderNodes}
                    onSelect={(value) => {
                      if (!value.startsWith('prompt:')) return
                      const promptId = Number(value.slice('prompt:'.length))
                      const node = nodes.find((item) => item.prompts.some((prompt) => prompt.id === promptId))
                      const flow = flows.find((item) => item.id === node?.flow_id)
                      setSelectedPromptId(promptId)
                      if (node && flow) {
                        setOpenNodeId(node.id)
                        setParams({ project: String(activeProject.id), flow: String(flow.id) })
                        remember(activeProject, flow, node.id, node.name)
                      }
                    }}
                  />
                  </div>
                  <ScrollEdges />
                  </div>
                  <aside className="relative flex min-h-0 min-w-0 w-full flex-1 flex-col">
              {selectedPrompt && openNode ? (
                <div className="flex h-full min-h-0 flex-col">
                  <p className="mb-3 shrink-0 truncate text-xs text-muted-foreground">{openNode.name}</p>
                  <NodeDetail
                    prompt={selectedPrompt}
                    onChanged={async () => {
                      await queryClient.invalidateQueries({ queryKey: ['flow-detail', openNode.flow_id] })
                    }}
                    onError={(message) => toast.error(message)}
                    onSuccess={(message) => toast.success(message)}
                    onAskDelete={() => {
                      const entry = selectedPrompt
                      const node = openNode
                      if (!entry || !node) return
                      askConfirm(
                        {
                          title: `从节点中删除「${entry.title}」？`,
                          body: '库中原文保留。',
                          confirmLabel: '删除',
                          cancelLabel: '取消',
                          destructive: true,
                        },
                        () => {
                          void deleteFlowEntry(entry.id)
                            .then(async () => {
                              setSelectedPromptId(null)
                              await queryClient.invalidateQueries({ queryKey: ['flow-detail', node.flow_id] })
                              toast.success('Prompt 已删除')
                            })
                            .catch((error: unknown) => toast.error(errorText(error, '删除失败')))
                        },
                      )
                    }}
                  />
                </div>
              ) : (
                <div className="relative min-h-0 flex-1">
                <pre data-swarm-target="" className="prompt-scroll h-full min-h-48 whitespace-pre-wrap break-words rounded-xl border border-border bg-transparent px-4 py-3 text-[13px] leading-6 text-muted-foreground">
                  <TextType as="span" text="点一条 Prompt，正文显示在这里。" loop={false} showCursor={false} typingSpeed={28} />
                </pre>
                <ScrollEdges />
                </div>
              )}
                  </aside>
                </div>
              )}
          </FadeContent>
          {actionMenu ? (
            <DockMenu
              key={`${actionMenu.nodeId ?? 'new'}-${actionMenu.mode}`}
              rows={actionRows}
              edge={actionMenu.edge}
              tokens={dockMenuTokens(theme)}
              label={actionMenu.mode === 'create' ? '新增节点…' : actionMenu.mode === 'prompt' ? '新增 Prompt…' : actionMenu.mode === 'project-edit' ? '编辑项目' : actionMenu.mode === 'project' ? '项目菜单' : '节点菜单'}
              pressingRef={menuPress}
              leading={
                actionMenu.mode === 'actions' || actionMenu.mode === 'project' ? undefined : actionMenu.mode === 'project-edit' ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      submitProjectEdit()
                    }}
                  >
                    <input
                      className="dock-menu-field"
                      data-swarm-target=""
                      value={menuName}
                      aria-label="项目名称"
                      placeholder="项目名称"
                      onChange={(event) => setMenuName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActionMenu(null)
                        event.stopPropagation()
                      }}
                    />
                    <textarea
                      className="dock-menu-area"
                      data-swarm-target=""
                      value={menuBody}
                      aria-label="项目描述"
                      placeholder="描述"
                      onChange={(event) => setMenuBody(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActionMenu(null)
                        event.stopPropagation()
                      }}
                    />
                  </form>
                ) : actionMenu.mode === 'prompt' ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      submitPrompt()
                    }}
                  >
                    <input
                      className="dock-menu-field"
                      data-swarm-target=""
                      value={menuName}
                      aria-label="Prompt 名称"
                      placeholder="Prompt 名称"
                      onChange={(event) => setMenuName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActionMenu(null)
                        event.stopPropagation()
                      }}
                    />
                    <textarea
                      className="dock-menu-area"
                      data-swarm-target=""
                      value={menuBody}
                      aria-label="Prompt 正文"
                      placeholder="正文"
                      onChange={(event) => setMenuBody(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActionMenu(null)
                        event.stopPropagation()
                      }}
                    />
                  </form>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      submitNodeName()
                    }}
                  >
                    <input
                      className="dock-menu-field"
                      data-swarm-target=""
                      value={menuName}
                      aria-label="新节点名称"
                      placeholder="输入名称，回车确认"
                      onChange={(event) => setMenuName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') setActionMenu(null)
                        event.stopPropagation()
                      }}
                    />
                  </form>
                )
              }
              onSelect={(row) => row.onClick?.()}
              onDismiss={() => setActionMenu(null)}
            />
          ) : null}
        </>
      )}

      {projectEditorOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setProjectEditorOpen(false)}>
          <div onClick={(event) => event.stopPropagation()}>
            <Stepper
              step={projectStep}
              onStepChange={setProjectStep}
              linear
              theme={theme}
              accentColor={theme === 'dark' ? '#2997ff' : '#0071e3'}
              width={440}
              backButtonText="上一步"
              nextButtonText="继续"
              completeButtonText={busy.isPending ? '创建中…' : '创建'}
              nextButtonProps={{
                disabled: busy.isPending || (projectStep === 1 && !projectForm.name.trim()),
                onClick: (event) => {
                  if (projectStep === 1 && !projectForm.name.trim()) {
                    event.preventDefault()
                    return
                  }
                  if (projectStep !== 2) return
                  event.preventDefault()
                  if (!projectForm.name.trim() || busy.isPending) return
                  void busy.mutateAsync(async () => {
                    const created = await createProject({
                      name: projectForm.name.trim(),
                      description: projectForm.description.trim() || null,
                    })
                    setProjectEditorOpen(false)
                    setParams({ project: String(created.id) })
                    await refreshProject(created.id)
                    toast.success('项目已创建')
                  })
                },
              }}
            >
              <Step title="项目名">
                <label className="block space-y-2">
                  <span className="text-[15px] font-medium">项目名</span>
                  <input
                    className={swarmBox}
                    data-swarm-target=""
                    value={projectForm.name}
                    onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })}
                    placeholder="名称"
                    aria-label="项目名称"
                  />
                </label>
              </Step>
              <Step title="描述">
                <label className="block space-y-2">
                  <span className="text-[15px] font-medium">描述</span>
                  <textarea
                    className={`${swarmBox} min-h-24 resize-none`}
                    data-swarm-target=""
                    value={projectForm.description}
                    onChange={(event) => setProjectForm({ ...projectForm, description: event.target.value })}
                    placeholder="可选"
                    aria-label="项目描述"
                  />
                </label>
              </Step>
            </Stepper>
          </div>
        </div>
      ) : null}
      <ConfirmDialog
        request={confirm}
        onCancel={() => {
          confirmAction.current = null
          setConfirm(null)
        }}
        onConfirm={() => {
          const action = confirmAction.current
          confirmAction.current = null
          setConfirm(null)
          action?.()
        }}
      />
    </div>
  )
}

type ActionMenu = {
  nodeId: number | null
  mode: 'actions' | 'create' | 'prompt' | 'project' | 'project-edit'
  edge: { left: number; right: number; top: number }
} | null

const GLIDE_COLORS = {
  light: { accent: '#1d1d1f', surface: '#f2f2f7', highlight: '#e4e4e7', text: '#1d1d1f' },
  dark: { accent: '#f5f5f5', surface: '#27272a', highlight: '#3f3f46', text: '#f5f5f5' },
} as const

function glideVars(theme: 'light' | 'dark', menuWidth: number): CSSProperties {
  const color = GLIDE_COLORS[theme]
  return {
    '--gs-accent': color.accent,
    '--gs-surface': color.surface,
    '--gs-highlight': color.highlight,
    '--gs-text': color.text,
    '--gs-radius': '12px',
    '--gs-inner-radius': '8px',
    '--gs-row': '30px',
    '--gs-font': '13px',
    '--gs-menu-w': `${menuWidth}px`,
    '--gs-pop': '180ms',
    '--gs-glide': '220ms',
    '--gs-origin': 'top right',
  } as CSSProperties
}

function NodeImportMenu({
  node,
  library,
  open,
  pending,
  theme,
  onOpenChange,
  onPick,
}: {
  node: FlowNode
  library: PromptItem[]
  open: boolean
  pending: boolean
  theme: 'light' | 'dark'
  onOpenChange: (open: boolean) => void
  onPick: (itemId: number) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const [place, setPlace] = useState<{ top?: number; bottom?: number; left: number } | null>(null)
  const [shown, setShown] = useState(false)
  const linked = new Set(node.prompts.map((item) => item.source_item_id).filter((id): id is number => id != null))
  const choices = library.filter((item) => !linked.has(item.id))

  useEffect(() => setActive(null), [open, node.id])
  useEffect(() => {
    if (!open || !place) {
      setShown(false)
      return
    }
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [open, place])
  useLayoutEffect(() => {
    if (!open || !rootRef.current) return
    const rect = rootRef.current.getBoundingClientRect()
    const width = 280
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    if (window.innerHeight - rect.bottom < 240) setPlace({ bottom: window.innerHeight - rect.top + 6, left })
    else setPlace({ top: rect.bottom + 6, left })
  }, [open, choices.length])
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      onOpenChange(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onOpenChange(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onOpenChange])

  return (
    <div ref={rootRef} className="glide-select" style={{ ...glideVars(theme, 280), zIndex: open ? 40 : undefined }}>
      <WarmTooltip content={`导入到${node.name}`} side="right" surfaceColor={theme === 'dark' ? '#2a2a2e' : '#f5f5f7'} inkColor={theme === 'dark' ? '#f5f5f5' : '#1d1d1f'}>
      <button
        type="button"
        className="branched-menu__add"
        aria-label={`导入到${node.name}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={(event) => {
          event.stopPropagation()
          onOpenChange(!open)
        }}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M7 2v10M2 7h10" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      </button>
      </WarmTooltip>
      {open && place
        ? createPortal(
            <div ref={menuRef} className="glide-select" style={glideVars(theme, 280)}>
              <div className="glide-select__menu glide-select__menu--glass" data-state={shown ? 'open' : 'closed'} role="presentation" style={{ position: 'fixed', top: place.top, bottom: place.bottom, left: place.left, width: 280 }}>
          <FloatingGlass radius={12}>
          <div className="glide-select__list" role="listbox" aria-label={`导入到${node.name}`} style={{ maxHeight: 280, overflowY: 'auto' }}>
            <span
              className="glide-select__pill"
              aria-hidden="true"
              style={{
                transform: active != null ? `translateY(${active * 31}px)` : undefined,
                opacity: active != null ? 1 : 0,
              }}
            />
            {choices.length === 0 ? (
              <p className="px-2.5 py-2 text-[13px]" style={{ color: 'var(--gs-text)', opacity: 0.6 }}>
                没有可导入的条目
              </p>
            ) : null}
            {choices.map((item, index) => (
              <button
                key={item.id}
                type="button"
                role="option"
                className="glide-select__option w-full border-0 bg-transparent text-left font-[inherit]"
                disabled={pending}
                onMouseEnter={() => setActive(index)}
                onClick={() => onPick(item.id)}
              >
                <span className="glide-select__name">{item.title}</span>
                {item.category ? <span className="glide-select__tag">{item.category}</span> : null}
              </button>
            ))}
          </div>
          </FloatingGlass>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}

function NodeDetail({
  prompt,
  onChanged,
  onError,
  onSuccess,
  onAskDelete,
}: {
  prompt: FlowNode['prompts'][number]
  onChanged: () => Promise<void>
  onError: (message: string) => void
  onSuccess: (message: string) => void
  onAskDelete: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ title: '', body: '' })
  useEffect(() => {
    setEditing(false)
    setDraft({ title: prompt.title, body: prompt.body })
  }, [prompt.id, prompt.title, prompt.body])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {editing ? (
        <form
          className="flex min-h-0 flex-1 flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            if (!draft.title.trim() || !draft.body.trim()) return
            void updateFlowEntry(prompt.id, { title: draft.title.trim(), body: draft.body })
              .then(async () => {
                setEditing(false)
                await onChanged()
                onSuccess('Prompt 已保存')
              })
              .catch((error: unknown) => onError(errorText(error, '保存失败')))
          }}
        >
          <input className={`${swarmBox} shrink-0`} data-swarm-target="" value={draft.title} aria-label="Prompt 名称" onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
          <textarea className={`${swarmBox} prompt-scroll min-h-0 flex-1 resize-none`} data-swarm-target="" value={draft.body} aria-label="Prompt 正文" onChange={(event) => setDraft({ ...draft, body: event.target.value })} />
          <div className="flex shrink-0 gap-2">
            <button className={btnPrimary} type="submit">保存</button>
            <button className={btnGhost} type="button" onClick={() => setEditing(false)}>取消</button>
          </div>
        </form>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center gap-2">
            <strong className="min-w-0 flex-1 truncate text-sm" data-swarm-target="">{prompt.title}</strong>
            <button type="button" className={btnGhost} onClick={() => setEditing(true)}>编辑</button>
            <button
              type="button"
              className={btnDanger}
              onClick={onAskDelete}
            >
              删除
            </button>
          </div>
          <div className="relative mt-2 flex min-h-0 flex-1 flex-col">
          <pre data-swarm-target="" className="prompt-scroll min-h-0 flex-1 whitespace-pre-wrap break-words rounded-xl border border-border bg-transparent px-4 py-3 text-[15px] leading-6 text-foreground">{prompt.body}</pre>
          <ScrollEdges />
          </div>
        </div>
      )}
    </div>
  )
}
