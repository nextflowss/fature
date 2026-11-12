import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {effectiveStorefrontDesign,contrastText,STOREFRONT_DEFAULTS,HEX_COLOR} from "../src/components/delivery/store/storefrontDesignModel.mjs";
import {orderedComplementGroups,canCompleteGroup} from "../src/components/delivery/catalog/complementSequence.mjs";

test("new store has a readable layout even without design preferences",()=>{
  const d=effectiveStorefrontDesign(null);
  assert.equal(d.menu_layout,"list");
  assert.equal(d.logo_background_mode,"solid");
  assert.deepEqual(d,STOREFRONT_DEFAULTS);
});
test("uploaded colors and both supported layouts persist as public design",()=>{
  const d=effectiveStorefrontDesign({primary_color:"#dc4e76",header_background_color:"#000000",menu_layout:"grid",logo_background_mode:"transparent",welcome_message:"Bem vindo"});
  assert.equal(d.primary_color,"#dc4e76");
  assert.equal(d.menu_layout,"grid");
  assert.equal(d.logo_background_mode,"transparent");
  assert.equal(d.welcome_message,"Bem vindo");
});
test("unknown or invalid colors cannot inject arbitrary CSS through theme",()=>{
  const d=effectiveStorefrontDesign({primary_color:"red;url(fake)",menu_layout:"sidebar",header_text_color:"#abc"});
  assert.equal(d.primary_color,STOREFRONT_DEFAULTS.primary_color);
  assert.equal(d.menu_layout,"list");
  assert.equal(d.header_text_color,STOREFRONT_DEFAULTS.header_text_color);
  assert.equal(HEX_COLOR.test("#112233"),true);
  assert.equal(HEX_COLOR.test("#12 23"),false);
});
test("buttons have readable contrast with light or dark chosen colors",()=>{
  assert.equal(contrastText("#ffffff"),"#0f172a");
  assert.equal(contrastText("#000000"),"#ffffff");
  assert.equal(contrastText("#0ea5e9"),"#0f172a");
});
test("groups appear by configured order, then options by configured order",()=>{
  const groups=[
    {id:"dessert",name:"Coberturas",sort_order:20,product_ids:["p"],active:true,min_select:0,max_select:3,options:[{id:"c",name:"C",sort_order:3},{id:"a",name:"A",sort_order:1},{id:"b",name:"B",sort_order:2}]},
    {id:"flavour",name:"Escolha o sabor",sort_order:1,product_ids:["p"],active:true,min_select:1,max_select:1,options:[{id:"chocolate",name:"Chocolate",sort_order:2},{id:"morango",name:"Morango",sort_order:1}]},
    {id:"not-my-product",name:"Not mine",sort_order:0,product_ids:["other"],active:true},
  ];
  const result=orderedComplementGroups(groups,"p");
  assert.deepEqual(result.map(g=>g.id),["flavour","dessert"]);
  assert.deepEqual(result[0].options.map(o=>o.id),["morango","chocolate"]);
  assert.deepEqual(result[1].options.map(o=>o.id),["a","b","c"]);
  assert.deepEqual(groups[0].options.map(o=>o.id),["c","a","b"],"source must not be mutated");
});
test("paused options and paused groups cannot be selected",()=>{
  const now=new Date();
  const groups=[{id:"g",active:true,product_ids:["p"],options:[{id:"a",active:false},{id:"b",active:true,paused_until:new Date(now.getTime()+600000).toISOString()},{id:"c",active:true}]}];
  const result=orderedComplementGroups(groups,"p");
  assert.deepEqual(result[0].options.map(o=>o.id),["c"]);
});
test("mandatory complement blocks the next step until minimum is met",()=>{
  const group={min_select:1,max_select:2,options:[{id:"one"},{id:"two"},{id:"three"}]};
  assert.equal(canCompleteGroup(group,[]),false);
  assert.equal(canCompleteGroup(group,["one"]),true);
  assert.equal(canCompleteGroup(group,["one","two"]),true);
  assert.equal(canCompleteGroup(group,["one","two","three"]),false);
  assert.equal(canCompleteGroup(group,["unknown"]),false);
  assert.equal(canCompleteGroup(group,["one","one"]),false);
});
test("optional complement can be skipped but cannot exceed max",()=>{
  const group={min_select:0,max_select:1,options:[{id:"a"},{id:"b"}]};
  assert.equal(canCompleteGroup(group,[]),true);
  assert.equal(canCompleteGroup(group,["a"]),true);
  assert.equal(canCompleteGroup(group,["a","b"]),false);
});
test("public API exposes the theme plus sorted groups and options",()=>{
  const src=fs.readFileSync("base44/functions/getPublicMenu/entry.ts","utf8");
  for(const key of ["logo_url","banner_url","menu_layout","logo_background_mode","category_background_color","welcome_message","page_background_url","header_text_color"]){
    assert.match(src,new RegExp(key+": profile\\."+key));
  }
  assert.ok(src.includes("sort((a,b)=>Number(a.sort_order||0)"));
});
test("storefront supports both layouts and product cards no longer contain plus button",()=>{
  const src=fs.readFileSync("src/pages/StoreMenu.jsx","utf8");
  const card=fs.readFileSync("src/components/delivery/store/StorefrontProductCard.jsx","utf8");
  assert.match(src,/menu_layout==="grid"/);
  assert.match(src,/StorefrontProductCard/);
  assert.match(card,/Pedir/);
  assert.doesNotMatch(card,/<Plus\b/);
  assert.match(src,/ProductCustomizer/);
});
test("the shared customizer enforces step by step completion for POS and online",()=>{
  const src=fs.readFileSync("src/components/delivery/ProductCustomizer.jsx","utf8");
  assert.match(src,/orderedComplementGroups/);
  assert.match(src,/canCompleteGroup/);
  assert.match(src,/disabled=\{!canAdvance\}/);
  assert.match(src,/setStep/);
  assert.match(src,/onAdd/);
});
test("store owner updates branding through a restricted backend, never direct service role in browser",()=>{
  const src=fs.readFileSync("base44/functions/manageStoreBranding/entry.ts","utf8");
  const ui=fs.readFileSync("src/components/delivery/store/StorefrontDesignPanel.jsx","utf8");
  assert.match(src,/TenantMembership\.filter/);
  assert.match(src,/access_role:"owner",active:true/);
  assert.match(src,/organization_id:organization,updated_date:expected/);
  assert.match(src,/Object\.keys\(design\)\.some\(key=>!allowed\.has\(key\)\)/);
  assert.match(ui,/manageStoreBranding/);
  assert.doesNotMatch(ui,/asServiceRole/);
});
test("image uploads use public Base44 storage and validate size/type",()=>{
  const src=fs.readFileSync("src/components/delivery/store/StorefrontDesignPanel.jsx","utf8");
  assert.match(src,/integrations\.Core\.UploadFile/);
  assert.match(src,/image\/png/);
  assert.match(src,/image\/webp/);
  assert.match(src,/file\.size/);
  assert.doesNotMatch(src,/Como exibir o logotipo\?/);
  assert.doesNotMatch(src,/<ColorInput title="Cor de fundo do logotipo"/);
  assert.doesNotMatch(src,/update\("logo_background_mode"/);
});
test("logo sem seletor: mantém transparência e arredonda imagem com fundo automaticamente",()=>{
  const editor=fs.readFileSync("src/components/delivery/store/StorefrontDesignPanel.jsx","utf8");
  const publicMenu=fs.readFileSync("src/pages/StoreMenu.jsx","utf8");
  assert.match(editor,/<FileUpload label="Logotipo"/);
  assert.match(editor,/A transparência é mantida automaticamente/);
  assert.match(editor,/overflow-hidden rounded-xl bg-transparent/);
  assert.match(editor,/rounded-xl object-contain/);
  assert.match(publicMenu,/overflow-hidden rounded-2xl bg-transparent/);
  assert.match(publicMenu,/rounded-2xl object-contain/);
  assert.doesNotMatch(publicMenu,/design\.logo_background_mode/);
  assert.doesNotMatch(publicMenu,/design\.logo_background_color/);
});
test("StoreProfile keeps tenant-scoped read and admin-only entity mutation",()=>{
  const schema=JSON.parse(fs.readFileSync("base44/entities/StoreProfile.jsonc","utf8"));
  assert.equal(schema.properties.menu_layout.enum.includes("grid"),true);
  assert.equal(schema.properties.logo_background_mode.enum.includes("transparent"),true);
  assert.equal(schema.rls.update.user_condition.role,"admin");
  assert.equal(schema.rls.read.$or[0]["data.organization_id"],"{{user.data.organization_id}}");
});
