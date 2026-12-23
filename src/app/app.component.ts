import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

type Role = 'admin' | 'client';
type TaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'On Hold' | 'Rejected';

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

  token = '';
  me: SessionUser | null = null;
  tasks: Task[] = [];
  users: User[] = [];
  editId = 0;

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
      [task.emp, task.iqama, task.by].join(' ').toLowerCase().includes(q)
    );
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
    this.token = '';
    this.me = null;
    this.tasks = [];
    this.users = [];
    this.searchQuery = '';
    this.statusFilter = '';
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
    document.getElementById('taskForm')?.scrollIntoView({ behavior: 'smooth' });
  }

  async saveTask(): Promise<void> {
    const input = { id: this.editId, ...this.taskForm };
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
