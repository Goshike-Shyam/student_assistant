'use client'

import { useCallback, useEffect, useState } from 'react'

type SubjectState = {
  studentId: string | null
  subjects: string[]
  loading: boolean
  error: string | null
}

const EMPTY_SUBJECTS: string[] = []

export function useStudentSubjects(studentId: string | null) {
  const [state, setState] = useState<SubjectState>({
    studentId: null,
    subjects: [],
    loading: false,
    error: null,
  })

  const retry = useCallback(async () => {
    if (!studentId) {
      setState({ studentId: null, subjects: [], loading: false, error: null })
      return
    }

    setState((current) => ({
      studentId,
      subjects: current.studentId === studentId ? current.subjects : [],
      loading: true,
      error: current.studentId === studentId ? current.error : null,
    }))

    try {
      const response = await fetch(
        `/api/users/${encodeURIComponent(studentId)}/subjects`,
        { cache: 'no-store' },
      )
      if (!response.ok) throw new Error(`HTTP ${response.status}`)

      const data: unknown = await response.json()
      if (
        !data ||
        typeof data !== 'object' ||
        !('subjects' in data) ||
        !Array.isArray(data.subjects) ||
        data.subjects.some((subject) => typeof subject !== 'string')
      ) {
        throw new Error('Invalid subjects response')
      }

      setState({
        studentId,
        subjects: data.subjects,
        loading: false,
        error: null,
      })
    } catch {
      setState({
        studentId,
        subjects: [],
        loading: false,
        error: 'Unable to load your subjects. Please refresh the page.',
      })
    }
  }, [studentId])

  useEffect(() => {
    void retry()
  }, [retry])

  const stateMatchesStudent = state.studentId === studentId

  return {
    subjects: stateMatchesStudent ? state.subjects : EMPTY_SUBJECTS,
    loading: Boolean(studentId) && (!stateMatchesStudent || state.loading),
    error: stateMatchesStudent ? state.error : null,
    retry,
  }
}
