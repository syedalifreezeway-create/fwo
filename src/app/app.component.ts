import { Component, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, NgForm, NgModel } from '@angular/forms';

type Role = 'admin' | 'client';
type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'On Hold' | 'Rejected';
type TaskSortKey = 'id' | 'at' | 'iqama' | 'emp' | 'type' | 'status';

interface User {
  username: string;
  name: string;
  role?: Role;
  active: boolean;
}

interface Task {
  id: number;
  at: string;
  iqama: string;
  emp: string;
  type: string;
  desc: string;
  email: string;
  status: TaskStatus;
  by: string;
}

interface SessionUser {
  name: string;
  role: Role;
}

interface ApiEnvelope<T> {
  ok: boolean;
  result: T;
  error?: string;
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  // Keep this URL unchanged: it is the existing Google Apps Script / Google Sheets backend.
  readonly apiUrl = 'https://script.google.com/macros/s/AKfycbxgO457QrbiEWGfyd7BxN5lV6iRXRfMFpOKBdaxpBnT9H0kM5YSE7T4jZA_9lWc8b3L/exec';
  backgroundVideoPlaying = false;
  backgroundVideoUnavailable = false;
  private backgroundVideoPausedByUser = false;
  private backgroundVideoIndex = 0;
  private readonly backgroundVideos = [
    { label: 'Construction workforce', local: 'assets/construction-hd.mp4', fallback: 'https://videos.pexels.com/video-files/10810473/10810473-hd_1280_720_30fps.mp4' },
    { label: 'Workforce on site', local: 'assets/workforce-team-hd.mp4', fallback: 'https://videos.pexels.com/video-files/5434223/5434223-hd_1280_720_24fps.mp4' },
    { label: 'Construction safety briefing', local: 'assets/safety-assembly-hd.mp4', fallback: 'https://videos.pexels.com/video-files/8964378/8964378-hd_1280_720_50fps.mp4' },
    { label: 'Construction teamwork', local: 'assets/construction-teamwork-hd.mp4', fallback: 'https://videos.pexels.com/video-files/30331740/13002129_1280_720_30fps.mp4' },
    { label: 'Scaffolding safety inspection', local: 'assets/scaffolding-safety-hd.mp4', fallback: 'https://videos.pexels.com/video-files/32244795/13751990_1280_720_50fps.mp4' }
  ];

  toggleBackgroundVideo(video: HTMLVideoElement): void {
    if (video.paused) {
      this.backgroundVideoPausedByUser = false;
      video.autoplay = true;
      video.muted = true;
      video.play().catch(() => {
        // A failed local source can be replaced by handleBackgroundVideoError.
        // Autoplay restrictions may also require another explicit click.
      });
    } else {
      this.backgroundVideoPausedByUser = true;
      video.autoplay = false;
      video.pause();
    }
  }

  limitBackgroundVideo(video: HTMLVideoElement): void {
    if (video.currentTime >= 9 && !video.paused) this.nextBackgroundVideo(video);
  }

  nextBackgroundVideo(video: HTMLVideoElement): void {
    this.backgroundVideoIndex = (this.backgroundVideoIndex + 1) % this.backgroundVideos.length;
    delete video.dataset['fallbackTried'];
    video.src = this.backgroundVideos[this.backgroundVideoIndex].local;
    video.load();
    if (!this.backgroundVideoPausedByUser) {
      video.muted = true;
      video.play().catch(() => { /* The play control remains available if autoplay is blocked. */ });
    }
  }

  handleBackgroundVideoError(video: HTMLVideoElement): void {
    if (!video.dataset['fallbackTried']) {
      video.dataset['fallbackTried'] = 'true';
      video.src = this.backgroundVideos[this.backgroundVideoIndex].fallback;
      video.load();
      if (!this.backgroundVideoPausedByUser) {
        video.muted = true;
        video.play().catch(() => { /* The play control remains available if autoplay is blocked. */ });
      }
    } else {
      this.backgroundVideoPlaying = false;
      this.backgroundVideoUnavailable = true;
    }
  }

  token = '';
  me: SessionUser | null = null;
  tasks: Task[] = [];
  users: User[] = [];
  editId = 0;
  showRequestForm = false;

  @ViewChild('newRequestButton') newRequestButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('requestForm') set requestForm(element: ElementRef<HTMLFormElement> | undefined) {
    if (!element) return;
    const form = element.nativeElement;
    form.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    form.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  }

  openRequestForm(): void {
    this.resetTaskForm();
    this.showRequestForm = true;
  }

  closeRequestForm(): void {
    this.resetTaskForm();
    this.newRequestButton?.nativeElement.focus();
  }

  view: 'login' | 'super' | 'app' = 'login';
  toastMessage = '';
  busyState = false;
  private toastTimer?: ReturnType<typeof setTimeout>;

  loginForm = { username: '', password: '' };
  superForm = { superUser: '', superPass: '', username: '', password: '', name: '', role: 'client' as Role };
  taskForm = { iqama: '', emp: '', type: 'Visa Process', email: '', status: 'Pending' as TaskStatus, desc: '' };
  userForm = { username: '', name: '', password: '', active: '1' };
  searchQuery = '';
  statusFilter = '';
  requestTypeFilter = '';
  sortKey: TaskSortKey = 'at';
  sortDirection: 'asc' | 'desc' = 'desc';
  page = 1;
  pageSize = 10;

  readonly requestTypes = ['Visa Process', 'Iqama Expiry', 'Transfer Request', 'Iqama Renewal', 'Exit/Re-entry Visa', 'Others'];
  readonly statuses: TaskStatus[] = ['Pending', 'In Progress', 'Completed', 'On Hold', 'Rejected'];

  get isAdmin(): boolean { return this.me?.role === 'admin'; }
  get totalCount(): number { return this.tasks.length; }
  get pendingCount(): number { return this.tasks.filter(t => t.status === 'Pending').length; }
  get completedCount(): number { return this.tasks.filter(t => t.status === 'Completed').length; }
  get showDescription(): boolean { return this.taskForm.type === 'Others'; }

  get filteredTasks(): Task[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.tasks.filter(task =>
      (!this.statusFilter || task.status === this.statusFilter) &&
      (!this.requestTypeFilter || task.type === this.requestTypeFilter) &&
      [task.id, task.emp, task.iqama, task.by, task.email, task.type, task.desc, task.status].join(' ').toLowerCase().includes(q)
    );
  }

  get sortedTasks(): Task[] {
    const direction = this.sortDirection === 'asc' ? 1 : -1;
    return [...this.filteredTasks].sort((a, b) => {
      let comparison: number;
      if (this.sortKey === 'id') comparison = a.id - b.id;
      else if (this.sortKey === 'at') comparison = (Date.parse(a.at) || 0) - (Date.parse(b.at) || 0);
      else comparison = String(a[this.sortKey] ?? '').localeCompare(String(b[this.sortKey] ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return (comparison || a.id - b.id) * direction;
    });
  }

  get pageCount(): number { return Math.max(1, Math.ceil(this.filteredTasks.length / this.pageSize)); }
  get currentPage(): number { return Math.min(Math.max(1, this.page), this.pageCount); }
  get pageStart(): number { return this.filteredTasks.length ? (this.currentPage - 1) * this.pageSize + 1 : 0; }
  get pageEnd(): number { return Math.min(this.currentPage * this.pageSize, this.filteredTasks.length); }
  get pagedTasks(): Task[] { return this.sortedTasks.slice((this.currentPage - 1) * this.pageSize, this.currentPage * this.pageSize); }
  get hasTaskFilters(): boolean { return !!(this.searchQuery.trim() || this.statusFilter || this.requestTypeFilter); }

  selectStatusTile(status: '' | TaskStatus): void {
    this.statusFilter = this.statusFilter === status ? '' : status;
    this.page = 1;
  }

  sortTasks(key: TaskSortKey): void {
    this.sortDirection = this.sortKey === key ? (this.sortDirection === 'asc' ? 'desc' : 'asc') : (key === 'at' || key === 'id' ? 'desc' : 'asc');
    this.sortKey = key;
    this.page = 1;
  }

  sortIndicator(key: TaskSortKey): string { return this.sortKey === key ? (this.sortDirection === 'asc' ? '↑' : '↓') : '↕'; }
  ariaSort(key: TaskSortKey): string { return this.sortKey === key ? (this.sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'; }

  clearTaskFilters(): void {
    this.searchQuery = '';
    this.statusFilter = '';
    this.requestTypeFilter = '';
    this.page = 1;
  }

  exportTasks(): void {
    const rows = this.sortedTasks;
    if (!rows.length) return;
    // Quoting alone does not prevent spreadsheet formula interpretation.
    const cell = (value: unknown): string => {
      let text = String(value ?? '');
      if (/^[\s\uFEFF]*[=+@-]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const header = ['Request ID', 'Date', 'Iqama / ID', 'Employee', 'Request type', 'Description', this.isAdmin ? 'Client' : 'Email', 'Status'];
    const data = rows.map(task => [task.id, this.formatDate(task.at), task.iqama, task.emp, task.type, task.desc, this.isAdmin ? task.by : task.email, task.status]);
    const csv = '\uFEFF' + [header, ...data].map(row => row.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `requests-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast(`Exported ${rows.length} requests`);
  }

  async api<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
    this.busyState = true;
    try {
      let response: Response;
      try {
        response = await fetch(this.apiUrl, {
          method: 'POST',
          body: JSON.stringify({ action, p: { token: this.token, ...payload } })
        });
      } catch {
        throw new Error('Could not connect to the server. Check your internet, URL and deployment.');
      }
      const data = await response.json() as ApiEnvelope<T>;
      if (!data.ok) throw new Error(data.error || 'The request could not be completed.');
      return data.result;
    } finally {
      this.busyState = false;
    }
  }

  showToast(message: string): void {
    this.toastMessage = message;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastMessage = '', 3500);
  }

  handleError(error: unknown): void {
    const message = error instanceof Error ? error.message : 'Something went wrong.';
    this.showToast(message);
    if (message.startsWith('Session')) this.signOut();
  }

  async login(): Promise<void> {
    try {
      const result = await this.api<{ token: string; user: SessionUser }>('login', {
        username: this.loginForm.username, password: this.loginForm.password
      });
      this.token = result.token;
      this.me = result.user;
      this.loginForm.password = '';
      this.view = 'app';
      this.resetTaskForm();
      await this.load();
    } catch (error) { this.handleError(error); }
  }

  openSuperAdmin(): void {
    this.superForm = { superUser: '', superPass: '', username: '', password: '', name: '', role: 'client' };
    this.view = 'super';
  }

  async saveSuperAdminUser(): Promise<void> {
    try {
      await this.api('superSave', {
        superUser: this.superForm.superUser, superPass: this.superForm.superPass,
        username: this.superForm.username, password: this.superForm.password,
        name: this.superForm.name, role: this.superForm.role
      });
      this.view = 'login';
      this.showToast('ID saved. You can now sign in.');
    } catch (error) { this.handleError(error); }
  }

  signOut(): void {
    this.backgroundVideoPlaying = false;
    this.backgroundVideoUnavailable = false;
    this.backgroundVideoPausedByUser = false;
    this.backgroundVideoIndex = 0;
    this.resetTaskForm();
    this.token = '';
    this.me = null;
    this.tasks = [];
    this.users = [];
    this.clearTaskFilters();
    this.sortKey = 'at';
    this.sortDirection = 'desc';
    this.pageSize = 10;
    this.userForm = { username: '', name: '', password: '', active: '1' };
    this.view = 'login';
  }

  async logout(): Promise<void> {
    try { await this.api('logout'); } catch { /* Sign out locally even if the network is unavailable. */ }
    this.signOut();
  }

  async load(): Promise<void> {
    try {
      const result = await this.api<{ tasks: Task[]; users: User[] }>('data');
      this.tasks = result.tasks ?? [];
      this.users = result.users ?? [];
    } catch (error) { this.handleError(error); }
  }

  resetTaskForm(): void {
    this.showRequestForm = false;
    this.editId = 0;
    this.taskForm = { iqama: '', emp: '', type: 'Visa Process', email: '', status: 'Pending', desc: '' };
  }

  editTask(id: number): void {
    const task = this.tasks.find(item => item.id === id);
    if (!task) return;
    this.editId = id;
    this.taskForm = {
      iqama: task.iqama, emp: task.emp, type: task.type, email: task.email || '',
      status: task.status, desc: task.desc || ''
    };
    this.showRequestForm = true;
    document.getElementById('taskForm')?.scrollIntoView({ behavior: 'smooth' });
  }

  setIqama(value: string, field: NgModel): void {
    const digits = value.replace(/[^0-9]/g, '').slice(0, 10);
    this.taskForm.iqama = digits;
    if (value !== digits) {
      field.control.setValue(digits, { emitViewToModelChange: false });
    }
  }

  async saveTask(form?: NgForm): Promise<void> {
    form?.control.markAllAsTouched();
    if (this.busyState) return;
    if (!/^[0-9]{10}$/.test(this.taskForm.iqama)) {
      this.showToast('Iqama / ID must contain exactly 10 digits (0–9).');
      return;
    }
    const employee = this.taskForm.emp.trim();
    const description = this.taskForm.desc.trim();
    if (!employee) {
      this.showToast('Employee name is required.');
      return;
    }
    if (!this.requestTypes.includes(this.taskForm.type)) {
      this.showToast('Please select a request type.');
      return;
    }
    if (this.taskForm.type === 'Others' && !description) {
      this.showToast('Please describe your request when selecting Others.');
      return;
    }
    if (form?.invalid) {
      this.showToast('Please correct the highlighted fields before saving.');
      return;
    }
    const input = { id: this.editId, ...this.taskForm, emp: employee, desc: description };
    try {
      await this.api(this.editId ? 'update' : 'create', { input });
      this.showToast('Task saved');
      this.resetTaskForm();
      await this.load();
    } catch (error) { this.handleError(error); }
  }

  async removeTask(): Promise<void> {
    if (!this.editId || !confirm(`Delete task #${this.editId}?`)) return;
    try {
      await this.api('remove', { id: this.editId });
      this.showToast('Task deleted');
      this.resetTaskForm();
      await this.load();
    } catch (error) { this.handleError(error); }
  }

  async saveUser(): Promise<void> {
    try {
      await this.api('saveUser', {
        username: this.userForm.username, name: this.userForm.name,
        password: this.userForm.password, active: !!this.userForm.active
      });
      this.showToast('User saved');
      this.userForm = { username: '', name: '', password: '', active: '1' };
      await this.load();
    } catch (error) { this.handleError(error); }
  }

  editUser(user: User): void {
    this.userForm = {
      username: user.username, name: user.name, password: '', active: user.active ? '1' : ''
    };
    document.getElementById('userForm')?.scrollIntoView({ behavior: 'smooth' });
  }

  trackTask(_index: number, task: Task): number { return task.id; }
  trackUser(_index: number, user: User): string { return user.username; }
  statusClass(status: TaskStatus): string { return status.replace(/\s/g, ''); }
  formatDate(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB');
  }
}
