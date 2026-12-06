'use client'

/**
 * components/booking/StepIndicator.tsx
 * Visual progress indicator for the booking wizard.
 */

import { Check } from 'lucide-react'

interface Step {
  id: number
  label: string
  icon: React.ElementType
}

interface StepIndicatorProps {
  steps: Step[]
  currentStep: number
}

export function StepIndicator({ steps, currentStep }: StepIndicatorProps) {
  return (
    <div className="flex items-center gap-1">
      {steps.map((step, index) => {
        const isCompleted = step.id < currentStep
        const isActive = step.id === currentStep
        const Icon = step.icon

        return (
          <div key={step.id} className="flex items-center">
            <div className="flex items-center gap-2">
              <div
                className={`
                  w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-all
                  ${isCompleted ? 'bg-brand-wash text-brand' : ''}
                  ${isActive ? 'bg-brand text-white' : ''}
                  ${!isCompleted && !isActive ? 'bg-sand-dark text-ink-soft' : ''}
                `}
              >
                {isCompleted ? <Check size={12} strokeWidth={3} /> : step.id}
              </div>
              <span
                className={`text-sm hidden sm:block ${
                  isActive ? 'font-bold text-ink' : isCompleted ? 'font-semibold text-brand' : 'font-medium text-ink-soft'
                }`}
              >
                {step.label}
              </span>
            </div>
            {index < steps.length - 1 && (
              <div
                className={`
                  w-10 h-px mx-3 transition-colors
                  ${step.id < currentStep ? 'bg-brand' : 'bg-sand-dark'}
                `}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
