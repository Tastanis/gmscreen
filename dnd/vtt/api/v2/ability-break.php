<?php
declare(strict_types=1);
// An ability breaks pieces of the map (walls, objects, floor squares, cubes of summoned walls) picked on the board.
// The pieces are named by the page that picked them; the store breaks only what is standing and breakable.
require_once __DIR__.'/_common.php';
$auth=vttSyncV2RequireAuthenticated();
if(($_SERVER['REQUEST_METHOD']??'')!=='POST')vttSyncV2Respond(405,['success'=>false,'error'=>'POST required.']);
try{
 $request=vttSyncV2ReadJson();
 // "offer": what could break near a creature, for the picker (outlines only). Reads only.
 if(($request['offer']??false)===true){
  if(!is_string($request['sceneId']??null)||$request['sceneId']===''||strlen($request['sceneId'])>160)throw new InvalidArgumentException('Invalid break request.');
  $what=in_array($request['what']??'any',['any','wall','floor'],true)?($request['what']??'any'):'any';
  $offer=vttSyncV2Store()->abilityBreakOffer($request['sceneId'],$request['origin']??null,(int)($request['within']??1),$what,(bool)$auth['isGM']);
  vttSyncV2Respond(200,['success'=>true,'result'=>$offer]);
 }
 foreach(['sceneId','operationId'] as $key)if(!is_string($request[$key]??null)||$request[$key]==='')throw new InvalidArgumentException('Invalid break request.');
 $result=vttSyncV2Store()->abilityBreak($request['sceneId'],$request['ids']??null,(string)$auth['user'],$request['operationId'],$request['unreduced']??[]);
 vttSyncV2Respond(200,['success'=>true,'result'=>$result]);
}catch(InvalidArgumentException $e){vttSyncV2Respond(422,['success'=>false,'error'=>$e->getMessage()]);}
catch(Throwable $e){error_log('[VTT] Ability break: '.$e->getMessage());vttSyncV2Respond(500,['success'=>false,'error'=>'The break was not confirmed.']);}
