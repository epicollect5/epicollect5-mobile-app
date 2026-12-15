import { modalController } from '@ionic/vue';
import ModalProjectUpdater from '@/components/modals/ModalProjectUpdater.vue';
import { useRootStore } from '@/stores/root-store';
import { projectModel } from '@/models/project-model';

//imp: this presenter lives outside the SFC on purpose: update-local-project
//imports the SFC default export (which carries the compiled render) through
//here. A named export from inside the .vue file would close over the bare
//options object, whose render is tree-shaken away at build because nothing
//imports the default export - the modal then mounts with no output and no
//error (blank updater modal, update hanging on dismiss).
export async function showUpdaterModal(header) {
    const rootStore = useRootStore();
    //Seed the first form name so the divider is static from the first frame:
    //the updated structure's name only arrives after the project fetch inside
    //updateProject, and a band popping in mid-modal reads as broken. The
    //initial onProgress event corrects it if the first form was renamed
    rootStore.progressUpdate = {
        total: 0,
        done: 0,
        formName: projectModel.getFirstFormRef() ? projectModel.getFirstFormName() : '',
        entriesDone: 0,
        entriesTotal: 0
    };
    const modal = await modalController.create({
        cssClass: 'modal-project-updater',
        component: ModalProjectUpdater,
        showBackdrop: true,
        backdropDismiss: false,
        componentProps: {
            header
        }
    });
    rootStore.isProjectUpdateModalActive = true;
    await modal.present();
    return { modal };
}

export async function cleanupUpdateModal(handle) {
    const rootStore = useRootStore();
    if (handle) {
        await handle.modal.dismiss();
    }
    rootStore.isProjectUpdating = false;
    rootStore.isProjectUpdateModalActive = false;
    rootStore.progressUpdate = { total: 0, done: 0, formName: '', entriesDone: 0, entriesTotal: 0 };
    rootStore.updateDone = false;
}
