import { Bar, Rectangle, ResponsiveContainer } from 'recharts'
import { barColorForStatus } from '../lib/results'

const maxBarWidth = 48
const initialDimension = { width: 320, height: 280 }

function ScoreBar({ x, y, width, height, payload }) {
    const color = barColorForStatus(payload.status)
    // Keep the same corner proportions when ten bars share a phone screen.
    const radius = Math.min(8 * width / maxBarWidth, height / 2)
    return (
        <Rectangle
            x={x} y={y} width={width} height={height}
            radius={[radius, radius, 0, 0]}
            fill={color} fillOpacity={0.88} stroke={color} strokeWidth={Math.min(2, height / 2)}
        />
    )
}

export function ScoreBars({ isAnimationActive }) {
    return <Bar dataKey="score" name="Score" maxBarSize={maxBarWidth} shape={<ScoreBar />} isAnimationActive={isAnimationActive} />
}

export default function ChartFrame({ children, className, style }) {
    return (
        <div className={className} style={style}>
            <ResponsiveContainer width="100%" height="100%" initialDimension={initialDimension}>
                {children}
            </ResponsiveContainer>
        </div>
    )
}
