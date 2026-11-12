export const STAFF_ROLES=["manager","cashier","attendant","kitchen"];
export const PERMISSION_KEYS=[
  "can_operate_pos",
  "can_operate_kitchen",
  "can_close_table",
  "can_cancel_orders",
  "can_adjust_items",
  "can_change_payment"
];
export const DEFAULT_ROLE_PERMISSIONS={
  manager:{can_operate_pos:true,can_operate_kitchen:true,can_close_table:true,can_cancel_orders:true,can_adjust_items:true,can_change_payment:true},
  cashier:{can_operate_pos:true,can_operate_kitchen:false,can_close_table:true,can_cancel_orders:false,can_adjust_items:true,can_change_payment:true},
  attendant:{can_operate_pos:true,can_operate_kitchen:false,can_close_table:false,can_cancel_orders:false,can_adjust_items:true,can_change_payment:false},
  kitchen:{can_operate_pos:false,can_operate_kitchen:true,can_close_table:false,can_cancel_orders:false,can_adjust_items:false,can_change_payment:false}
};
export const STAFF_LABELS={manager:"Gerente",cashier:"Caixa",attendant:"Atendente",kitchen:"Cozinha"};
export const ALL_PERMISSIONS=Object.freeze(Object.fromEntries(PERMISSION_KEYS.map(k=>[k,true])));
export const EMPTY_PERMISSIONS=Object.freeze(Object.fromEntries(PERMISSION_KEYS.map(k=>[k,false])));

export function normalizeStaffPermissions(input={},role="attendant"){
  if(!STAFF_ROLES.includes(role))throw new Error("Função inválida.");
  const defaults=DEFAULT_ROLE_PERMISSIONS[role];
  const permissions=Object.fromEntries(PERMISSION_KEYS.map(key=>[key,input[key]===undefined?defaults[key]:input[key]===true]));
  if(!permissions.can_operate_pos) {
    permissions.can_close_table=false;
    permissions.can_adjust_items=false;
    permissions.can_change_payment=false;
  }
  return permissions;
}
export function permissionsForMembership(membership,superAdmin=false){
  if(superAdmin)return {...ALL_PERMISSIONS,can_manage_team:true,can_edit_store:true};
  if(!membership||membership.active!==true)return {...EMPTY_PERMISSIONS,can_manage_team:false,can_edit_store:false};
  if(membership.access_role==="owner")return {...ALL_PERMISSIONS,can_manage_team:true,can_edit_store:true};
  if(membership.access_role!=="staff")return {...EMPTY_PERMISSIONS,can_manage_team:false,can_edit_store:false};
  return {...Object.fromEntries(PERMISSION_KEYS.map(key=>[key,membership[key]===true])),
    can_manage_team:false,can_edit_store:false};
}
export function canPerform(permissions,action){
  if(!Object.hasOwn(permissions,action))return false;
  return permissions[action]===true;
}
