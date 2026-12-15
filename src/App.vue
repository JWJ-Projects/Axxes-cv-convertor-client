<script setup lang="ts">
import { reactive, ref } from 'vue'
import { apiRequest, type AccessLevel, type Tokens } from './api'
import './style.css'

type Metadata = { file_path: string; applicant_name: string; job_title: string; timestamps: string }
type Job = { job_id: string; status: string; pid?: number }
const baseUrl = ref('/api')
const tokens = reactive<Tokens>({ user: '', publisher: '', administrator: '' })
const levels: AccessLevel[] = ['user', 'publisher', 'administrator']
const inputs = ref<string[]>([])
const outputs = ref<Metadata[]>([])
const inputsLoaded = ref(false)
const outputsLoaded = ref(false)
const selectedCv = ref('')
const extract = ref(true)
const file = ref<File | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const jobId = ref('')
const jobs = ref<Job[]>([])
const format = ref<'pdf' | 'json'>('pdf')
const pending = reactive(new Set<string>())
const notice = ref<{ kind: 'success' | 'error'; text: string } | null>(null)
const history = ref<{ time: string; action: string; result: string }[]>([])

async function perform(key: string, action: () => Promise<string>) {
  if (pending.has(key)) return
  pending.add(key)
  notice.value = null
  try {
    const result = await action()
    notice.value = { kind: 'success', text: result }
    history.value.unshift({ time: new Date().toLocaleTimeString(), action: key, result })
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error)
    notice.value = { kind: 'error', text }
    history.value.unshift({ time: new Date().toLocaleTimeString(), action: key, result: text })
  } finally {
    history.value = history.value.slice(0, 15)
    pending.delete(key)
  }
}

function request(level: AccessLevel, path: string, init?: RequestInit) {
  return apiRequest(baseUrl.value, tokens, level, path, init)
}
async function loadInputs() {
  inputs.value = await (await request('user', '/input_cvs')).json()
  inputsLoaded.value = true
  return `Loaded ${inputs.value.length} input CVs.`
}
async function loadOutputs() {
  outputs.value = await (await request('user', '/output_cvs')).json()
  outputsLoaded.value = true
  return `Loaded ${outputs.value.length} output records.`
}
function chooseFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
}
async function upload() {
  if (!file.value) throw new Error('Choose a PDF first.')
  if (file.value.size > 100_000) throw new Error('The backend allows PDFs up to 100 kB (100,000 bytes).')
  const body = new FormData()
  body.append('file', file.value)
  const result = await (await request('publisher', '/input_cvs', { method: 'POST', body })).text()
  file.value = null
  if (fileInput.value) fileInput.value.value = ''
  // Refresh separately so a listing failure does not disguise a successful upload.
  if (tokens.user.trim()) await perform('Refresh inputs', loadInputs)
  return result
}
async function startJob() {
  const filename = selectedCv.value.trim()
  if (!filename) throw new Error('Select or enter an input filename.')
  const job: Job = await (await request('publisher', `/input_cvs/${encodeURIComponent(filename)}?extract=${extract.value}`, { method: 'POST' })).json()
  jobs.value.unshift(job)
  jobId.value = job.job_id
  return `Job ${job.job_id} started. Use Check & download to retrieve the result.`
}
async function checkJob() {
  const id = jobId.value.trim()
  if (!id) throw new Error('Enter a job ID first.')
  const response = await request('publisher', `/jobs/${encodeURIComponent(id)}?format=${format.value}`)
  if (response.status === 202) {
    const result = await response.json() as { status: string }
    const job = jobs.value.find((item) => item.job_id === id)
    if (job) job.status = result.status
    return `Job ${id}: ${result.status}. Check again shortly.`
  }
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `cv-${id}.${format.value}`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  const job = jobs.value.find((item) => item.job_id === id)
  if (job) job.status = 'completed'
  return `Job completed. Downloaded ${format.value.toUpperCase()} result.`
}
function deleteCvs(kind: 'input' | 'output') {
  if (!window.confirm(`Permanently delete ALL ${kind} CVs${kind === 'output' ? ' and their published metadata' : ''}? This cannot be undone.`)) return
  void perform(`Delete ${kind} CVs`, async () => {
    const result = await (await request('administrator', `/${kind}_cvs`, { method: 'DELETE' })).text()
    if (kind === 'input') {
      inputs.value = []
      inputsLoaded.value = false
      selectedCv.value = ''
    } else {
      outputs.value = []
      outputsLoaded.value = false
    }
    return result
  })
}
</script>

<template>
  <div class="dashboard">
    <header class="topbar">
      <a class="brand" href="#"><span class="brand-mark">a</span> axxes<span class="brand-light"> / CV converter</span></a>
      <span class="badge">Local workspace</span>
    </header>
    <main>
      <section class="intro">
        <p class="eyebrow">CANDIDATE OPERATIONS</p>
        <h1>From candidate CV to Axxes profile.</h1>
        <p>Upload, convert and retrieve standardized CVs from one workspace.</p>
      </section>

      <section class="card connection" aria-labelledby="connection-title">
        <div class="section-heading"><h2 id="connection-title">Connection</h2><span class="muted">Tokens are kept in memory only</span></div>
        <div class="connection-grid">
          <label>API base URL<input v-model="baseUrl" placeholder="/api" spellcheck="false" /><small>/api uses the local development proxy.</small></label>
          <label v-for="level in levels" :key="level">{{ level }} token<input v-model="tokens[level]" type="password" :aria-label="`${level} token`" autocomplete="off" spellcheck="false" /></label>
        </div>
        <p class="hint">Use the matching API_USER_TOKEN, API_PUBLISHER_TOKEN and API_ADMINISTRATOR_TOKEN from the backend. Tokens are separate, not inherited by role.</p>
      </section>

      <div v-if="notice" :class="['notice', notice.kind]" role="status" aria-live="polite">
        <span>{{ notice.text }}</span><button class="dismiss" aria-label="Dismiss message" @click="notice = null">×</button>
      </div>

      <div class="workspace-grid">
        <section class="card" aria-labelledby="upload-title">
          <p class="eyebrow">01 / UPLOAD</p><h2 id="upload-title">Add an original CV</h2>
          <p class="muted">PDF only · maximum 100 kB · up to 3 pages</p>
          <form @submit.prevent="perform('Upload CV', upload)">
            <label class="upload-area">Choose a candidate PDF<input ref="fileInput" type="file" accept=".pdf,application/pdf" required @change="chooseFile" /><small v-if="file">{{ file.name }} · {{ (file.size / 1000).toFixed(1) }} kB</small></label>
            <button type="submit" :disabled="pending.has('Upload CV') || !file">{{ pending.has('Upload CV') ? 'Uploading…' : 'Upload CV' }}</button>
          </form>
        </section>

        <section class="card" aria-labelledby="process-title">
          <p class="eyebrow">02 / CONVERT</p><h2 id="process-title">Start processing</h2>
          <form @submit.prevent="perform('Start processing', startJob)">
            <label>Input filename<input v-model="selectedCv" list="input-filenames" placeholder="Select below or enter filename.pdf" required /><datalist id="input-filenames"><option v-for="name in inputs" :key="name" :value="name" /></datalist></label>
            <label class="checkbox"><input v-model="extract" type="checkbox" /> Extract from original PDF (GPU required)</label>
            <p class="hint">Turn off extraction only if this filename already has cached extraction data. The backend accepts one running job per worker.</p>
            <button :disabled="pending.has('Start processing')">{{ pending.has('Start processing') ? 'Starting…' : 'Start conversion' }}</button>
          </form>
        </section>

        <section class="card" aria-labelledby="inputs-title">
          <div class="section-heading"><h2 id="inputs-title">Input library</h2><button class="secondary" :disabled="pending.has('Refresh inputs')" @click="perform('Refresh inputs', loadInputs)">{{ pending.has('Refresh inputs') ? 'Loading…' : 'Refresh inputs' }}</button></div>
          <p v-if="!inputs.length" class="empty">{{ inputsLoaded ? 'No input CVs found.' : 'Refresh to load available input CVs.' }}</p>
          <ul v-else class="file-list"><li v-for="name in inputs" :key="name"><span>{{ name }}</span><button class="secondary compact" @click="selectedCv = name">Select</button></li></ul>
        </section>

        <section class="card" aria-labelledby="jobs-title">
          <p class="eyebrow">03 / RETRIEVE</p><h2 id="jobs-title">Job status & download</h2>
          <form @submit.prevent="perform('Check job', checkJob)">
            <label>Job ID<input v-model="jobId" placeholder="Paste a job UUID" required spellcheck="false" /></label>
            <div class="download-row"><label>Result format<select v-model="format"><option value="pdf">PDF document</option><option value="json">JSON data</option></select></label><button :disabled="pending.has('Check job')">{{ pending.has('Check job') ? 'Checking…' : 'Check & download' }}</button></div>
          </form>
          <p class="hint">Running jobs return a status message; completed jobs download immediately. Backend restarts may lose job tracking.</p>
          <ul v-if="jobs.length" class="file-list"><li v-for="job in jobs" :key="job.job_id"><button class="job-link" @click="jobId = job.job_id">{{ job.job_id }}</button><span class="badge">{{ job.status }}</span></li></ul>
        </section>
      </div>

      <section class="card" aria-labelledby="outputs-title">
        <div class="section-heading"><div><p class="eyebrow">PUBLISHED RECORDS</p><h2 id="outputs-title">Output CVs</h2></div><button class="secondary" :disabled="pending.has('Refresh outputs')" @click="perform('Refresh outputs', loadOutputs)">{{ pending.has('Refresh outputs') ? 'Loading…' : 'Refresh outputs' }}</button></div>
        <p class="hint">This endpoint returns metadata only. Download files using their processing job ID above.</p>
        <div v-if="outputs.length" class="table-scroll"><table><thead><tr><th>Applicant</th><th>Job title</th><th>File</th><th>Updated</th></tr></thead><tbody><tr v-for="cv in outputs" :key="cv.file_path"><td>{{ cv.applicant_name }}</td><td>{{ cv.job_title }}</td><td>{{ cv.file_path }}</td><td>{{ cv.timestamps }}</td></tr></tbody></table></div>
        <p v-else class="empty">{{ outputsLoaded ? 'No published CVs found.' : 'Refresh to load published CV metadata.' }}</p>
      </section>

      <section class="card admin" aria-labelledby="admin-title">
        <div><h2 id="admin-title">Administration</h2><p class="hint">Bulk deletion requires the administrator token and confirmation. Output deletion does not remove job artifacts retained by the backend.</p></div>
        <div class="actions"><button class="danger" :disabled="pending.has('Delete input CVs')" @click="deleteCvs('input')">Delete all input CVs</button><button class="danger" :disabled="pending.has('Delete output CVs')" @click="deleteCvs('output')">Delete all output CVs</button></div>
      </section>

      <details class="card activity"><summary>Request activity <span class="muted">{{ history.length }} recent actions</span></summary><p v-if="!history.length" class="hint">Requests and responses will appear here. Tokens are never recorded.</p><ol v-else><li v-for="(entry, index) in history" :key="index"><span class="muted">{{ entry.time }}</span> <strong>{{ entry.action }}</strong><p>{{ entry.result }}</p></li></ol></details>
      <footer>Axxes CV converter · Review generated content before publication.</footer>
    </main>
  </div>
</template>
