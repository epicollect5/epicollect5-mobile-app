import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import fs from 'fs';
import path from 'path';
import { modalController } from '@ionic/vue';
import { modalsHandlerService } from '@/services/modals/modals-handler-service';
import { authPasswordlessService } from '@/services/auth/auth-passwordless-service';
import ModalPasswordlessSend from '@/components/modals/ModalPasswordlessSend.vue';

vi.mock('@/stores/root-store', () => ({
    useRootStore: vi.fn(() => ({
        language: 'en'
    }))
}));
vi.mock('@/services/auth/auth-passwordless-service', () => ({
    authPasswordlessService: { getCode: vi.fn() }
}));

describe('ModalPasswordlessSend', () => {
    it('pins a readable dark-mode email field', () => {
        //transparent input over the dark card washes out text, placeholder
        //and caret: the stylesheet must pin a black field, grey border and
        //matching caret under body.theme-dark
        const scss = fs.readFileSync(path.resolve(__dirname, '../../../../src/theme/components/modals/ModalPasswordlessSend.scss'), 'utf8');

        expect(scss).toContain('body.theme-dark .modal-passwordless-send');
        expect(scss).toContain('--background: #000');
        expect(scss).toContain('caret-color: var(--app-text)');
        expect(scss).toContain('--highlight-color-focused: var(--app-text)');
        expect(scss).toContain('--padding-start: 12px');
    });

    it('renders the email input', () => {
        const wrapper = shallowMount(ModalPasswordlessSend);

        expect(wrapper.find('ion-input').exists()).toBe(true);
    });

    describe('dismiss', () => {
        let dismissTopmostSpy;

        beforeEach(() => {
            dismissTopmostSpy = vi.spyOn(modalController, 'dismiss').mockResolvedValue(true);
            modalsHandlerService.modals.passwordlessSend = null;
        });

        afterEach(() => {
            dismissTopmostSpy.mockRestore();
            modalsHandlerService.modals.passwordlessSend = null;
        });

        it('dismisses the tracked instance when it is still open', () => {
            const trackedDismiss = vi.fn().mockResolvedValue(true);
            modalsHandlerService.modals.passwordlessSend = {dismiss: trackedDismiss};
            const wrapper = shallowMount(ModalPasswordlessSend);

            wrapper.vm.dismiss();

            expect(trackedDismiss).toHaveBeenCalledTimes(1);
            expect(dismissTopmostSpy).not.toHaveBeenCalled();
        });

        it('does not throw and closes the modal when the tracked reference is gone', () => {
            const wrapper = shallowMount(ModalPasswordlessSend);

            expect(() => wrapper.vm.dismiss()).not.toThrow();
            expect(dismissTopmostSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('requestPasswordlessCode', () => {
        beforeEach(() => {
            authPasswordlessService.getCode.mockReset();
        });

        it('sends only one code request and disables the send button while pending', async () => {
            //never settles: the request stays in flight for the assertions
            authPasswordlessService.getCode.mockImplementation(() => new Promise(() => {}));
            const wrapper = shallowMount(ModalPasswordlessSend);
            wrapper.vm.state.authPasswordlessCredentials.email = 'test@example.com';
            await wrapper.vm.$nextTick();

            const sendButton = () => wrapper.find('.passwordless-send-btn').element;
            expect(sendButton().disabled).toBeFalsy();

            wrapper.vm.requestPasswordlessCode();
            wrapper.vm.requestPasswordlessCode();
            await wrapper.vm.$nextTick();

            expect(authPasswordlessService.getCode).toHaveBeenCalledTimes(1);
            expect(sendButton().disabled).toBe(true);
        });
    });
});
