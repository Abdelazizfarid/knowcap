<template>
    <q-layout view="lHh Lpr lFf" class="flex-layout">
        <q-page-container class="flex-content">

            <router-view />
        </q-page-container>

    </q-layout>
</template>

<style scoped>
.flex-layout {
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
}

.flex-content {
    flex: 1;
    overflow: auto;
}
</style>
