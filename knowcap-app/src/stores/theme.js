import { defineStore } from 'pinia'

export const useThemeStore = defineStore('theme', {
    state: () => ({
        isDarkMode: false
    }),

    actions: {
        getStoredTheme() {
            if (typeof window === 'undefined') return null;
            return localStorage.getItem('theme');
        },

        getSystemPreference() {
            if (typeof window === 'undefined') return false;
            return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        },

        applyTheme(dark) {
            if (typeof window === 'undefined') return;
            const htmlElement = document.documentElement;
            if (dark) {
                htmlElement.classList.add('dark');
            } else {
                htmlElement.classList.remove('dark');
            }
        },

        saveTheme(dark) {
            if (typeof window === 'undefined') return;
            localStorage.setItem('theme', dark ? 'dark' : 'light');
        },

        initializeTheme() {
            const stored = this.getStoredTheme();
            if (stored) {
                this.isDarkMode = stored === 'dark';
            } else {
                this.isDarkMode = this.getSystemPreference();
            }
            this.applyTheme(this.isDarkMode);

            if (typeof window !== 'undefined' && window.matchMedia) {
                const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
                const handleSystemThemeChange = (event) => {
                    if (!this.getStoredTheme()) {
                        this.isDarkMode = event.matches;
                        this.applyTheme(this.isDarkMode);
                    }
                };
                mediaQuery.addEventListener('change', handleSystemThemeChange);
            }
        },

        toggleTheme() {
            this.isDarkMode = !this.isDarkMode;
            this.applyTheme(this.isDarkMode);
            this.saveTheme(this.isDarkMode);
        }
    }
})