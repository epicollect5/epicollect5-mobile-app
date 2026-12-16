import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import flushPromises from 'flush-promises';
import { modalController } from '@ionic/vue';
import { modalsHandlerService } from '@/services/modals/modals-handler-service';
import CardLoginDefault from '@/components/auth/CardLoginDefault.vue';

const store = vi.hoisted(() => ({
    language: 'en',
    device: { platform: 'android', osVersion: '13' },
    hasGoogleServices: true
}));

vi.mock('@/stores/root-store', () => ({ useRootStore: () => store }));
vi.mock('@/services/auth/auth-google-service', () => ({
    authGoogleService: { authGoogleUser: vi.fn() }
}));
vi.mock('@/services/auth/auth-apple-service', () => ({
    authAppleService: { authAppleUser: vi.fn() }
}));

function mountCard () {
    return shallowMount(CardLoginDefault, {
        props: { authMethods: [], authIds: {} }
    });
}

describe('CardLoginDefault', () => {
    let createSpy;

    beforeEach(() => {
        createSpy = vi.spyOn(modalController, 'create');
        modalsHandlerService.modals.passwordlessSend = null;
        modalsHandlerService._presentationOrder = [];
    });

    afterEach(() => {
        createSpy.mockRestore();
        modalsHandlerService.modals.passwordlessSend = null;
        modalsHandlerService._presentationOrder = [];
    });

    it('opens only one email login modal on a double tap', async () => {
        let resolveCreate;
        createSpy.mockImplementation(() => new Promise((resolve) => {
            resolveCreate = resolve;
        }));

        const wrapper = mountCard();

        wrapper.vm.openModalPasswordlessSend();
        wrapper.vm.openModalPasswordlessSend();

        const modal = {
            present: vi.fn().mockResolvedValue(true),
            onDidDismiss: vi.fn(() => new Promise(() => {}))
        };
        resolveCreate(modal);
        await flushPromises();

        expect(createSpy).toHaveBeenCalledTimes(1);
        expect(modal.present).toHaveBeenCalledTimes(1);
    });

    it('opens a new email login modal once the previous one is dismissed', async () => {
        const firstModal = {
            present: vi.fn().mockResolvedValue(true),
            onDidDismiss: vi.fn().mockResolvedValue({ data: null })
        };
        const secondModal = {
            present: vi.fn().mockResolvedValue(true),
            onDidDismiss: vi.fn(() => new Promise(() => {}))
        };
        createSpy
            .mockResolvedValueOnce(firstModal)
            .mockResolvedValueOnce(secondModal);

        const wrapper = mountCard();

        await wrapper.vm.openModalPasswordlessSend();
        await flushPromises();
        await wrapper.vm.openModalPasswordlessSend();

        expect(createSpy).toHaveBeenCalledTimes(2);
        expect(firstModal.present).toHaveBeenCalledTimes(1);
        expect(secondModal.present).toHaveBeenCalledTimes(1);
    });
});
