import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,test,vi} from 'vitest';
import BarcodeScanner from '../components/common/BarcodeScanner';
import {useAuthStore} from '../store/useAuthStore';

const initialMedia=Object.getOwnPropertyDescriptor(navigator,'mediaDevices');
afterEach(()=>{
 cleanup();
 if(initialMedia)Object.defineProperty(navigator,'mediaDevices',initialMedia);
 else Reflect.deleteProperty(navigator,'mediaDevices');
 useAuthStore.setState({language:'fr'});
});

test.each([['fr','Scanner un produit','Caméra','Lecteur USB','Saisie','Rechercher le produit'],
 ['en','Scan a product','Camera','USB scanner','Manual entry','Find product']] as const)
 ('scanner modes use translated labels and manual entry preserves leading zeroes (%s)',(language,title,camera,usb,manual,submit)=>{
  useAuthStore.setState({language});
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:undefined});
  const detect=vi.fn();
  const {container}=render(<BarcodeScanner onDetected={detect} onClose={()=>{}}/>);
  expect(screen.getByRole('dialog',{name:title})).toBeTruthy();
  expect(screen.getByRole('button',{name:camera}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:usb}));
  expect(screen.getByRole('textbox').getAttribute('readonly')).not.toBeNull();
  fireEvent.click(screen.getByRole('button',{name:manual}));
  const field=screen.getByRole('textbox');
  fireEvent.change(field,{target:{value:' 00123 '}});
  fireEvent.click(screen.getByRole('button',{name:submit}));
  expect(detect).toHaveBeenCalledWith('00123');
  expect(container.textContent).not.toMatch(/productScan|realCameraUsb|cameraMode|usbMode|manualMode|scannerTip|scannerStartError/);
 });
