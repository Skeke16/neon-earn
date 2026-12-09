package com.ironfrontier.blockops;

import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.MotionEvent;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Color;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.view.Window;
import android.view.WindowManager;
import java.util.ArrayList;
import java.util.Random;

public class MainActivity extends Activity {
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN, WindowManager.LayoutParams.FLAG_FULLSCREEN);
        getWindow().getDecorView().setSystemUiVisibility(5894 | 1024 | 512);
        setContentView(new GameView());
    }

    static class GameView extends View {
        Paint p = new Paint(3);
        Random rng = new Random(7);
        ArrayList<Bot> bots = new ArrayList<>();
        ArrayList<Shot> shots = new ArrayList<>();
        ArrayList<Crate> crates = new ArrayList<>();
        float px=800, py=510, hp=100, joyX, joyY, aimX=1100, aimY=510;
        float moveX, moveY;
        int ammo=30, reserve=120, kills=0, loot=0;
        long lastShot=0, lastTick=System.currentTimeMillis();
        boolean moving=false, firing=false, started=false, dead=false, extracted=false;
        float fireX, fireY, scale=1, ox, oy, worldW=1600, worldH=1020;
        String notice="CLEAR THE SECTOR • REACH EXTRACTION";
        int wave=1;
        GameView() {
            super(MainActivity.this);
            setLayerType(View.LAYER_TYPE_HARDWARE, null);
            for(int i=0;i<8;i++) bots.add(new Bot(180+rng.nextInt(1240),120+rng.nextInt(780)));
            for(int i=0;i<12;i++) crates.add(new Crate(120+rng.nextInt(1360),100+rng.nextInt(800)));
        }
        void color(int c){p.setColor(c);p.setStyle(Paint.Style.FILL);}
        void rect(Canvas c,float x,float y,float w,float h,int col){color(col);c.drawRect(x,y,x+w,y+h,p);}
        void round(Canvas c,float x,float y,float w,float h,float r,int col){color(col);c.drawRoundRect(x,y,x+w,y+h,r,r,p);}
        void txt(Canvas c,String s,float x,float y,float size,int col){color(col);p.setTypeface(Typeface.create("sans-serif-condensed",Typeface.BOLD));p.setTextSize(size);c.drawText(s,x,y,p);}
        @Override protected void onDraw(Canvas c) {
            super.onDraw(c);
            int sw=getWidth(), sh=getHeight();
            scale=Math.min(sw/960f,sh/540f); ox=(sw-960*scale)/2; oy=(sh-540*scale)/2;
            c.save(); c.translate(ox,oy); c.scale(scale,scale);
            rect(c,0,0,960,540,Color.rgb(15,24,27));
            if(!started){drawTitle(c);c.restore();postInvalidateDelayed(33);return;}
            long now=System.currentTimeMillis(); float dt=Math.min(.05f,(now-lastTick)/1000f); lastTick=now;
            update(dt,now);
            c.save(); c.translate(480-px*.48f,270-py*.48f); c.scale(.48f,.48f);
            drawWorld(c);
            c.restore();
            drawHud(c);
            if(dead || extracted) drawEnd(c);
            c.restore(); postInvalidateDelayed(33);
        }
        void drawTitle(Canvas c){
            rect(c,0,0,960,540,Color.rgb(13,22,25));
            for(int i=0;i<14;i++) rect(c,i*78,0,1,540,0xff243337);
            txt(c,"IRON FRONTIER",72,145,58,0xffe5ece6);
            txt(c,"BLOCK OPS",76,194,34,0xffffa43b);
            txt(c,"EXTRACTION • SURVIVE • LOOT",78,236,18,0xff91a5a0);
            round(c,76,315,280,70,10,0xffd98531);
            txt(c,"DEPLOY TO SECTOR",108,359,23,0xff10191b);
            txt(c,"MOBILE TACTICAL PROTOTYPE  /  BUILD 0.1",78,455,14,0xff718783);
        }
        void update(float dt,long now){
            if(dead||extracted)return;
            px=Math.max(35,Math.min(worldW-35,px+moveX*230*dt));
            py=Math.max(35,Math.min(worldH-35,py+moveY*230*dt));
            if(firing && ammo>0 && now-lastShot>190){
                lastShot=now; ammo--;
                float dx=aimX-px,dy=aimY-py, len=(float)Math.hypot(dx,dy); if(len<1)len=1;
                shots.add(new Shot(px,py,dx/len*720,dy/len*720));
            }
            for(int i=shots.size()-1;i>=0;i--){
                Shot s=shots.get(i); s.x+=s.vx*dt;s.y+=s.vy*dt;s.life-=dt;
                boolean hit=false;
                for(Bot b:bots) if(!b.dead && Math.hypot(s.x-b.x,s.y-b.y)<24){b.hp-=35;hit=true;if(b.hp<=0){b.dead=true;kills++;loot+=rng.nextInt(3)+1;}break;}
                if(hit||s.life<=0)shots.remove(i);
            }
            for(Bot b:bots) if(!b.dead){
                float dx=px-b.x,dy=py-b.y,len=(float)Math.hypot(dx,dy);
                if(len>1){b.x+=dx/len*52*dt;b.y+=dy/len*52*dt;}
                if(len<44 && now-b.lastHit>850){hp-=7;b.lastHit=now;notice="UNDER FIRE — BREAK CONTACT";}
            }
            if(hp<=0){hp=0;dead=true;notice="OPERATOR DOWN";}
            if(ammo==0 && reserve>0 && now-lastShot>900){int n=Math.min(30,reserve);ammo=n;reserve-=n;notice="MAGAZINE RELOADED";}
            if(Math.hypot(px-1450,py-850)<95){extracted=true;notice="EXTRACTION SUCCESSFUL";}
        }
        void drawWorld(Canvas c){
            rect(c,0,0,worldW,worldH,0xff293a35);
            for(int x=0;x<worldW;x+=80) for(int y=0;y<worldH;y+=80) rect(c,x,y,1,worldH,0x18202d28);
            for(int y=0;y<worldH;y+=80) rect(c,0,y,worldW,1,0x18202d28);
            // roads and cover
            rect(c,0,430,worldW,120,0xff39433d); rect(c,0,486,worldW,3,0xff596158);
            for(int i=0;i<crates.size();i++){Crate b=crates.get(i);rect(c,b.x-28,b.y-23,58,48,0xff624c35);rect(c,b.x-28,b.y-23,58,8,0xff94724b);rect(c,b.x-22,b.y-15,8,38,0xff493a2c);}
            // extraction beacon
            color(0x553dff83);c.drawCircle(1450,850,95,p);color(0xff35d875);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(7);c.drawCircle(1450,850,95,p);p.setStyle(Paint.Style.FILL);
            rect(c,1438,790,24,120,0xff35d875);rect(c,1405,820,90,12,0xffa6ffd0);
            for(Bot b:bots) if(!b.dead){rect(c,b.x-17,b.y-17,34,34,0xff8b3f39);rect(c,b.x-12,b.y-28,24,14,0xffc46b50);rect(c,b.x-21,b.y+14,42,8,0xff4a2928);rect(c,b.x-8,b.y-8,16,8,0xffffb078);}
            for(Shot s:shots){color(0xffffd47a);c.drawCircle(s.x,s.y,5,p);}
            // player block soldier
            rect(c,px-19,py-22,38,44,0xff3d8b91);rect(c,px-14,py-34,28,17,0xffb7a17b);rect(c,px-24,py+14,48,10,0xff233d43);
            color(0xffd9e5cf);c.drawCircle(px,py-28,5,p);
            color(0xffffcf72);p.setStrokeWidth(8);c.drawLine(px,py,px+(aimX-px)*.16f,py+(aimY-py)*.16f,p);
            txt(c,"EXTRACTION",1380,735,22,0xffb8ffd0);
        }
        void drawHud(Canvas c){
            round(c,18,15,285,72,9,0xdd101a1d);
            txt(c,"IRON FRONTIER  /  SECTOR 07",32,40,16,0xffe6eee8);
            txt(c,"KILLS "+kills+"     LOOT "+loot,32,68,18,0xffffbd67);
            round(c,322,18,190,22,6,0xff402e2c);round(c,322,18,190*hp/100f,22,6,0xffd95748);
            txt(c,"HP "+(int)hp,326,58,18,0xfff3eee6);
            round(c,790,16,152,66,8,0xdd101a1d);
            txt(c,"AMMO",805,39,13,0xff93aaa1);txt(c,ammo+" / "+reserve,805,67,23,0xffffd17c);
            txt(c,notice,325,105,15,0xffd6e0d8);
            // controls
            color(0x557eaaa4);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(3);c.drawCircle(105,425,68,p);c.drawCircle(105+moveX*28,425+moveY*28,25,p);p.setStyle(Paint.Style.FILL);
            round(c,815,390,112,92,46,0x99d65a45);txt(c,"FIRE",844,445,22,Color.WHITE);
            round(c,694,438,100,48,8,0xaa263b38);txt(c,"RELOAD",710,468,16,0xffe4ece5);
            round(c,18,475,170,42,7,0xaa182421);txt(c,"MOVE",32,503,15,0xffc5d4ca);
            round(c,760,475,182,42,7,0xaa182421);txt(c,"EXTRACT ZONE →",773,503,15,0xffb6f4ca);
        }
        void drawEnd(Canvas c){
            rect(c,0,0,960,540,0xbb081012);
            txt(c,extracted?"RAID COMPLETE":"MISSION FAILED",280,220,42,extracted?0xff8ff0b0:0xffff7969);
            txt(c,"KILLS  "+kills+"      LOOT  "+loot,350,270,24,0xfff2eee4);
            round(c,350,320,260,62,8,0xffd98531);txt(c,"DEPLOY AGAIN",392,359,22,0xff172124);
        }
        @Override public boolean onTouchEvent(MotionEvent e){
            float x=(e.getX()-ox)/scale,y=(e.getY()-oy)/scale;
            int a=e.getActionMasked(),id=e.getPointerId(e.getActionIndex());
            if(!started){if(a==MotionEvent.ACTION_DOWN){started=true;lastTick=System.currentTimeMillis();invalidate();}return true;}
            if(dead||extracted){if(a==MotionEvent.ACTION_DOWN){reset();}return true;}
            if(a==MotionEvent.ACTION_DOWN||a==MotionEvent.ACTION_POINTER_DOWN){
                if(x<300){moving=true;joyX=x;joyY=y;setMove(x,y);}
                else if(x>790 && y>350){firing=true;aimX=px+200;aimY=py;}
                else if(x>680 && y>425){int n=Math.min(30,reserve);reserve-=n;ammo=n;notice="MAGAZINE RELOADED";}
                else {aimX=px+(x-480)*2;aimY=py+(y-270)*2;}
            }
            if(a==MotionEvent.ACTION_MOVE){
                for(int i=0;i<e.getPointerCount();i++){float tx=(e.getX(i)-ox)/scale,ty=(e.getY(i)-oy)/scale;if(tx<300&&moving)setMove(tx,ty);else if(tx>300){aimX=px+(tx-480)*2;aimY=py+(ty-270)*2;}}
            }
            if(a==MotionEvent.ACTION_UP||a==MotionEvent.ACTION_POINTER_UP||a==MotionEvent.ACTION_CANCEL){moving=false;moveX=moveY=0;firing=false;}
            return true;
        }
        void setMove(float x,float y){float dx=x-joyX,dy=y-joyY,len=(float)Math.hypot(dx,dy);if(len>48){dx*=48/len;dy*=48/len;}moveX=dx/48;moveY=dy/48;}
        void reset(){px=800;py=510;hp=100;ammo=30;reserve=120;kills=loot=0;dead=extracted=false;started=true;shots.clear();bots.clear();for(int i=0;i<8;i++)bots.add(new Bot(180+rng.nextInt(1240),120+rng.nextInt(780)));notice="CLEAR THE SECTOR • REACH EXTRACTION";}
    }
    static class Bot {float x,y,hp=70;long lastHit=0;boolean dead=false;Bot(float a,float b){x=a;y=b;}}
    static class Shot {float x,y,vx,vy,life=1.2f;Shot(float a,float b,float c,float d){x=a;y=b;vx=c;vy=d;}}
    static class Crate {float x,y;Crate(float a,float b){x=a;y=b;}}
}
