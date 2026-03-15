import React from 'react'

interface Props {
  label: string
  value: number
  unit: string
  color: string
  bg: string
}

export default function MacroBadge({ label, value, unit, color, bg }: Props) {
  return (
    <div className={`flex flex-col items-center px-3 py-1.5 rounded-lg ${bg}`}>
      <span className={`text-xs font-semibold uppercase tracking-wider ${color}`}>{label}</span>
      <span className="text-white font-bold text-lg leading-none">
        {Math.round(value)}<span className="text-xs font-normal ml-0.5">{unit}</span>
      </span>
    </div>
  )
}
