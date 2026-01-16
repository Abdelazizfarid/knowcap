<template>
    <div class="tw-bg-background-primary tw-py-8">
        <div class="tw-flex tw-flex-col tw-gap-6">
            <div class="tw-flex tw-justify-between tw-items-start">
                <div>
                    <h2 class="tw-text-lg tw-font-semibold tw-text-text-primary">Billing and invoicing</h2>
                    <p class="tw-text-sm tw-text-text-tertiary">Here is your history of invoices and payments.</p>
                </div>
                <UIButton hierarchy="secondary" size="md" icon-left="download-cloud02-icon"
                    :disabled="selectedInvoices.length === 0" :loading="isDownloading" @click="handleBulkDownload">
                    Download selected
                </UIButton>
            </div>

            <div v-if="loading" class="tw-text-center tw-py-10 tw-text-text-tertiary">
                Loading billing history...
            </div>

            <div v-else-if="error" class="tw-text-center tw-py-10 tw-text-utility-danger-500">
                {{ error }}
            </div>

            <div v-else-if="invoices.length === 0"
                class="tw-text-center tw-py-10 tw-border tw-border-dashed tw-border-border-secondary tw-rounded-lg">
                <p class="tw-font-medium tw-text-text-secondary">No invoices found</p>
                <p class="tw-text-sm tw-text-text-tertiary">Your billing history will appear here.</p>
            </div>

            <div v-else
                class="tw-bg-background-primary tw-rounded-xl tw-border tw-border-border-secondary tw-shadow-xs tw-overflow-hidden">
                <table class="tw-w-full">
                    <thead class="tw-bg-background-primary">
                        <tr>
                            <th class="tw-px-5 tw-py-3 tw-w-12">
                                <UICheckbox v-model="selectAll" :indeterminate="isIndeterminate" />
                            </th>
                            <th class="tw-text-xs tw-font-semibold tw-text-text-quaternary tw-whitespace-nowrap">Invoice
                            </th>
                            <th class="tw-text-xs tw-font-semibold tw-text-text-quaternary tw-whitespace-nowrap">Billing
                                date</th>
                            <th class="tw-text-xs tw-font-semibold tw-text-text-quaternary tw-whitespace-nowrap">Status
                            </th>
                            <th class="tw-text-xs tw-font-semibold tw-text-text-quaternary tw-whitespace-nowrap">Amount
                            </th>
                            <th class="tw-px-6 tw-py-3"></th>
                        </tr>
                    </thead>
                    <tbody class="tw-divide-y tw-divide-border-secondary">
                        <tr v-for="invoice in invoices" :key="invoice.id">
                            <td class="tw-px-5 tw-py-4">
                                <UICheckbox v-model="invoice.selected" />
                            </td>
                            <td class="tw-px-5 tw-py-4">
                                <div class="tw-flex tw-items-center tw-gap-3">
                                    <FileTypeIcon type="pdf" />
                                    <span class="tw-text-sm tw-font-medium tw-text-text-primary">{{ `Invoice
                                        #${invoice.invoiceId.slice(-6)}` }}</span>
                                </div>
                            </td>
                            <td class="tw-px-6 tw-py-4 tw-text-sm tw-text-text-tertiary">{{ formatDate(invoice.created)
                                }}</td>
                            <td class="tw-px-6 tw-py-4">
                                <div v-if="invoice.status === 'paid'"
                                    class="tw-inline-flex tw-items-center tw-gap-1 tw-bg-utility-success-50 tw-text-utility-success-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-utility-success-200">
                                    <Icon name="check-icon" size="12" />
                                    <span>Paid</span>
                                </div>
                                <div v-else
                                    class="tw-inline-flex tw-items-center tw-gap-1 tw-bg-utility-warning-50 tw-text-utility-warning-700 tw-text-xs tw-font-medium tw-px-2 tw-py-0.5 tw-rounded-full tw-border tw-border-utility-warning-200">
                                    <Icon name="alert-circle-icon" size="12" />
                                    <span>{{ invoice.status }}</span>
                                </div>
                            </td>
                            <td class="tw-px-6 tw-py-4 tw-text-sm tw-text-text-tertiary">{{
                                formatCurrency(invoice.amountPaid) }}</td>
                            <td class="tw-px-6 tw-py-4">
                                <a :href="invoice.invoicePdfUrl" target="_blank" rel="noopener noreferrer">
                                    <UIButton hierarchy="link" size="sm" icon-left="download02-icon">Download</UIButton>
                                </a>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </div>
</template>

<script setup>
import { ref, watch, onMounted, computed } from 'vue';
import { useQuasar } from 'quasar'; // <-- 2. Import useQuasar for notifications
import { useBilling } from 'src/composables/useBilling';
import UIButton from 'src/components/ui/UIButton.vue';
import UICheckbox from 'src/components/ui/UICheckbox.vue';
import Icon from 'src/components/icons/Icon.vue';
import FileTypeIcon from 'src/components/icons/FileTypeIcon.vue';

const { userBillings, loading, error, loadBillings, getInvoicesAsZip } = useBilling();
const quasar = useQuasar(); // <-- 3. Initialize Quasar

const invoices = ref([]);
const selectAll = ref(false);
const isDownloading = ref(false); // <-- 4. Add a loading state for the button

const selectedInvoices = computed(() => invoices.value.filter(i => i.selected));
const isIndeterminate = computed(() => selectedInvoices.value.length > 0 && selectedInvoices.value.length < invoices.value.length);

// 5. Create the bulk download function
const handleBulkDownload = async () => {
    if (selectedInvoices.value.length === 0) return;

    isDownloading.value = true;

    quasar.loading.show()
    try {
        const invoiceIds = selectedInvoices.value.map(invoice => invoice.id);
        const result = await getInvoicesAsZip({ invoiceIds });

        if (result.data.url) {
            window.open(result.data.url, '_blank');
        } else {
            throw new Error('No URL returned from function');
        }

    } catch (err) {
        console.error("Bulk download failed:", err);
        quasar.notify({
            type: 'negative',
            message: 'An error occurred while preparing your download. Please try again.'
        });
    } finally {
        quasar.loading.hide()
        isDownloading.value = false;
    }
};


const formatDate = (timestamp) => {
    if (!timestamp || !timestamp.seconds) return 'N/A';
    return new Date(timestamp.seconds * 1000).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric'
    });
};

const formatCurrency = (amount) => {
    if (typeof amount !== 'number') return 'USD $0.00';
    return `USD ${(amount / 100).toFixed(2)}`;
};

onMounted(() => {
    loadBillings();
});

watch(userBillings, (newBillings) => {
    invoices.value = newBillings.map(b => ({ ...b, selected: false }));
});

watch(selectAll, (newValue) => {
    invoices.value.forEach(invoice => invoice.selected = newValue);
});

watch(selectedInvoices, (newSelected) => {
    if (invoices.value.length === 0) return;
    if (newSelected.length === 0) {
        selectAll.value = false;
    } else if (newSelected.length === invoices.value.length) {
        selectAll.value = true;
    }
}, { deep: true });
</script>