import { render } from '@solidjs/web'
import { App } from './App'
import './theme.css'

const root = document.getElementById('root')
if (!root) throw new Error('#root not found')
render(() => <App />, root)
