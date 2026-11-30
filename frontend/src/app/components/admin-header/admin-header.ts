import { Component, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services';

@Component({
  selector: 'app-admin-header',
  imports: [RouterLink],
  template: `
    <header class="brand">
      <a class="brand-link" routerLink="/">
        <img class="logo-img" src="/logo.png" alt="Mr. Hungry logo" />
        <p>Mr.Hungry</p>
      </a>
      <span class="admin-tag">ADMIN</span>
    </header>

    <div class="orange-bar">
      <button type="button" class="menu-btn" (click)="navOpen.update(v => !v)"
              [attr.aria-expanded]="navOpen()" aria-label="Toggle menu">&#9776;</button>

      <div class="spacer"></div>

      <div class="wrap">
        <button type="button" class="profile" (click)="open.set(!open())">&#128100; {{ auth.user()?.name ?? 'Admin' }}</button>
        @if (open()) {
          <div class="popover">
            <p class="p-name">{{ auth.user()?.name }}</p>
            <p>{{ auth.user()?.email }}</p>
            <a class="pop-btn" routerLink="/account">My account</a>
            <a class="pop-btn" routerLink="/cashier">Cashier dashboard</a>
            <a class="pop-btn" routerLink="/">Website</a>
            <button type="button" class="pop-btn" (click)="open.set(false); signOut.emit()">Log out</button>
          </div>
        }
      </div>
    </div>

    <nav class="nav" [class.expanded]="navOpen()">
      <div class="nav-items">
        @for (t of tabs(); track t.id) {
          <button type="button" class="nav-item"
                  [class.hidden]="!navOpen() && t.id !== active()"
                  (click)="pick(t.id)">
            @if (!navOpen() && t.id === active()) {
              <span class="play">&#9654;</span>
            }
            {{ t.label }}
          </button>
        }
      </div>

      <button type="button" class="nav-close" [class.invisible]="navOpen()"
              (click)="navOpen.set(true)" aria-label="Show all tabs">&#10005;</button>
    </nav>
  `,
  styles: `
    @import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;800;900&family=Krona+One&display=swap');
    :host { display: block; font-family: 'Montserrat', sans-serif; }
    *, *::before, *::after { box-sizing: border-box; }

    .brand { display: flex; align-items: center; gap: 12px; padding: 8px 40px; background: white; }
    .brand-link { display: flex; align-items: center; gap: 16px; color: inherit; text-decoration: none; }
    .logo-img { height: 40px; }
    .brand p { margin: 0; font-weight: 900; font-size: 24px; text-transform: uppercase; text-shadow: 2px 2px 4px rgba(0,0,0,.3); }
    .admin-tag { padding: 3px 12px; border-radius: 999px; background: #111; color: white; font-weight: 800; font-size: 11px; letter-spacing: 1px; }

    .orange-bar {
      position: sticky; top: 0; z-index: 20;
      display: flex; align-items: center; gap: 24px;
      background: #e8650c; padding: 8px 40px; box-shadow: 0 0 25px #e8640cb6;
    }
    .menu-btn {
      background: transparent; border: none; cursor: pointer; color: white;
      padding: 0; font-size: 44px; line-height: 1;
      text-shadow: 0 0 6px #fff, 0 0 20px #e8650c, 0 0 40px #e8650c;
    }
    .spacer { flex: 1; }
    .wrap { position: relative; }
    .profile {
      border: none; border-radius: 999px; padding: 8px 14px; background: #ffd9c4;
      font: 800 13px 'Montserrat', sans-serif; white-space: nowrap; cursor: pointer;
    }
    .popover {
      position: absolute; right: 0; top: 100%; margin-top: 8px; min-width: 210px;
      padding: 12px 14px; background: white; border-radius: 12px;
      box-shadow: 0 6px 18px rgba(0,0,0,.3); font-size: 13px;
    }
    .popover p { margin: 2px 0; }
    .p-name { font-weight: 800; }
    .pop-btn {
      display: block; width: 100%; margin-top: 8px; border: none; border-radius: 999px; padding: 9px 0;
      background: #111; color: white; text-align: center; text-decoration: none;
      font: 800 13px 'Montserrat', sans-serif; cursor: pointer;
    }

    .nav {
      display: flex; align-items: center; gap: 12px;
      background: linear-gradient(#2a2a2a, #000 60%);
      padding: 12px 40px 12px 100px; overflow: hidden; transition: padding 0.45s ease;
    }
    .nav.expanded { padding: 14px 40px; }
    .nav-items { display: flex; flex: 1; align-items: center; min-width: 0; }
    .nav-item {
      flex: 1 1 0; max-width: 600px; overflow: hidden; white-space: nowrap; padding: 6px 0;
      border: none; background: transparent; color: white;
      font-family: 'Krona One', sans-serif; font-size: 16px;
      text-shadow: 0 0 6px #fff, 0 0 14px #fff; cursor: pointer;
      transition: flex-grow 0.45s ease, max-width 0.45s ease, opacity 0.35s ease;
    }
    .nav-item:hover { color: #e8650c; }
    .nav-item.hidden { flex-grow: 0; max-width: 0; padding: 0; opacity: 0; pointer-events: none; }
    .nav-items:has(.hidden) .nav-item:not(.hidden) {
      flex: 0 0 auto; max-width: none; min-width: 140px; text-align: left;
    }
    .play { margin-right: 12px; font-size: 24px; vertical-align: middle; }
    .nav-close {
      width: 30px; height: 30px; flex: none; border-radius: 50%; border: 2px solid #fbe9c6;
      background: transparent; color: #fbe9c6; font-size: 14px; cursor: pointer; transition: opacity 0.3s;
    }
    .nav-close.invisible { opacity: 0; pointer-events: none; width: 0; border-width: 0; margin: 0; }

    @media (max-width: 767px) {
      .brand { padding: 6px 12px; } .brand p { font-size: 18px; } .logo-img { height: 28px; }
      .orange-bar { padding: 6px 10px; gap: 8px; }
      .menu-btn { font-size: 30px; }
      .profile { max-width: 130px; overflow: hidden; text-overflow: ellipsis; padding: 6px 10px; font-size: 10px; }
      .nav { padding: 10px 14px; }
      .nav.expanded { padding: 10px 8px; }
      .nav-item { font-size: 9px; }
      .play { margin-right: 6px; font-size: 14px; }
    }
  `,
})
export class AdminHeader {
  auth = inject(AuthService);

  tabs = input.required<{ id: string; label: string }[]>();
  active = input.required<string>();

  tabChange = output<string>();
  signOut = output<void>();

  open = signal(false);
  navOpen = signal(false);

  pick(id: string) {
    this.tabChange.emit(id);
    this.navOpen.set(false);
  }
}
