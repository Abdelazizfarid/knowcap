import { useAuthStore } from 'src/stores/auth'

const routes = [
  {
    path: '/settings',
    component: () => import('layouts/NavlessLayout.vue'),
    children: [
      {
        path: '',
        component: () => import('pages/SettingsPage.vue'),
        meta: { requiresAuth: true }
      }
    ],
    meta: { requiresAuth: true }
  },
  {
    path: '/',
    component: () => import('layouts/MainLayout.vue'),
    children: [
      // Home page
      {
        path: '',
        component: () => import('pages/HomePage.vue'),
        meta: { requiresAuth: true }
      },

      // Project routes
      {
        path: 'project/:projectId',
        meta: { requiresAuth: true },
        children: [
          {
            path: '',
            component: () => import('pages/ProjectPage.vue'),
            meta: { requiresAuth: true }
          },
          {
            path: 'meeting/:sourceId',
            component: () => import('pages/MeetingSourceView.vue'),
            name: 'meeting-view',
            meta: { requiresAuth: true }
          },
          {
            path: 'recording/:sourceId',
            name: 'recording-view',
            component: () => import('pages/MeetingSourceView.vue'),
            meta: { requiresAuth: true }
          }
        ]
      }
    ],
    meta: { requiresAuth: true }
  },
  {
    path: '/auth',
    component: () => import('layouts/NavlessLayout.vue'),
    children: [
      {
        path: '',
        component: () => import('pages/LoginPage.vue'),
        meta: { requiresGuest: true }
      },
      {
        path: 'register',
        component: () => import('pages/RegistrationPage.vue'),
        meta: { requiresGuest: true }
      }
    ],
  },
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
]

export default routes

export function setupAuthGuards(router) {
  router.beforeEach(async (to, from, next) => {
    const authStore = useAuthStore()

    await authStore.initializeAuth()

    const requiresAuth = to.matched.some(record => record.meta.requiresAuth)
    const requiresGuest = to.matched.some(record => record.meta.requiresGuest)

    if (requiresAuth && !authStore.isAuthenticated) {
      next({
        path: '/auth',
        query: { redirect: to.fullPath }
      })
    } else if (requiresGuest && authStore.isAuthenticated) {
      next('/')
    } else {
      next()
    }
  })
}