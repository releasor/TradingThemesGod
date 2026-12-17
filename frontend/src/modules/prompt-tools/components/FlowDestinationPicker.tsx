import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import { FieldGlideSelect } from '@/components/react-bits/GlideSelect/FieldGlideSelect'
import Stepper, { Step } from '@/components/react-bits/Stepper/Stepper'
import { fetchProjectTree, listProjects } from '@/modules/prompt-tools/api/projects'

export function FlowSaveStepper({
  busy = false,
  onComplete,
}: {
  busy?: boolean
  onComplete: (choice: { projectId: number; flowId: number; flowName: string }) => void
}) {
  const theme = useListTheme()
  const [step, setStep] = useState(1)
  const [projectId, setProjectId] = useState<number | null>(null)
  const [flowId, setFlowId] = useState<number | null>(null)
  const [flowName, setFlowName] = useState('')
  const projectsQuery = useQuery({ queryKey: ['flow-projects'], queryFn: listProjects })
  const treeQuery = useQuery({
    queryKey: ['flow-project', projectId],
    queryFn: () => fetchProjectTree(projectId as number),
    enabled: projectId != null,
  })
  const projects = projectsQuery.data ?? []
  const flows = [...(treeQuery.data?.flows ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
  const projectReady = projects.some((item) => item.id === projectId)
  const flowReady = flows.some((item) => item.id === flowId)

  return (
    <Stepper
      step={step}
      onStepChange={setStep}
      linear
      theme={theme}
      accentColor={theme === 'dark' ? '#2997ff' : '#0071e3'}
      width="100%"
      radius={16}
      backButtonText="上一步"
      nextButtonText="下一步"
      completeButtonText={busy ? '保存中…' : '存入'}
      nextButtonProps={{
        disabled: busy || (step === 1 && projectId == null) || (step === 2 && (flowId == null || treeQuery.isLoading)),
        onClick: (event) => {
          if (step === 1 && projectId == null) {
            event.preventDefault()
            return
          }
          if (step !== 2) return
          event.preventDefault()
          if (projectId == null || flowId == null || busy) return
          onComplete({ projectId, flowId, flowName })
        },
      }}
    >
      <Step title="项目">
        <FieldGlideSelect
          ariaLabel="选择项目"
          size="md"
          value={projectReady ? String(projectId) : ''}
          placeholder={projectsQuery.isLoading ? '正在加载项目' : projects.length === 0 ? '还没有项目' : '选择项目'}
          disabled={projectsQuery.isLoading || projects.length === 0}
          onChange={(next) => {
            const id = Number(next)
            const project = projects.find((item) => item.id === id)
            setProjectId(project ? project.id : null)
            setFlowId(null)
            setFlowName('')
          }}
          options={projects.map((item) => ({ value: String(item.id), label: item.name }))}
        />
      </Step>
      <Step title="流程">
        <FieldGlideSelect
          ariaLabel="选择流程"
          size="md"
          value={flowReady ? String(flowId) : ''}
          placeholder={projectId == null ? '先选择项目' : treeQuery.isLoading ? '正在加载流程' : flows.length === 0 ? '这个项目还没有流程' : '选择流程'}
          disabled={projectId == null || treeQuery.isLoading || flows.length === 0}
          onChange={(next) => {
            const id = Number(next)
            const flow = flows.find((item) => item.id === id)
            setFlowId(flow ? flow.id : null)
            setFlowName(flow?.name ?? '')
          }}
          options={flows.map((item) => ({ value: String(item.id), label: item.name }))}
        />
      </Step>
    </Stepper>
  )
}
