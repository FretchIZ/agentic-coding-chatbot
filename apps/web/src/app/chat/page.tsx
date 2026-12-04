'use client';

import { AppLayout } from '@/layouts/AppLayout';
import ChatInterface from '@/components/chat-interface';
import { useAuth } from '@/contexts/auth';
import { useConversations, type Message } from '@/lib/use-conversations';

export default function ChatPage() {
  const { user, signOut } = useAuth();
  const {
    list,
    activeId,
    active,
    requiresAuth,
    create,
    select,
    addMessage,
    updateMessages,
    remove,
  } = useConversations(user?.id);

  const handleAddMessage = (msg: Message, targetId?: string) => addMessage(msg, targetId);

  return (
    <AppLayout
      brandName="Nesteir"
      brandInitial="N"
      conversations={list}
      activeId={activeId}
      user={user}
      onNewChat={() => {
        create();
      }}
      onSelectConversation={select}
      onDeleteConversation={remove}
      onSignOut={signOut}
    >
      <ChatInterface
        conversation={active}
        requiresAuth={requiresAuth}
        onEnsureConversation={() => create()}
        onAddMessage={handleAddMessage}
        onUpdateMessages={updateMessages}
      />
    </AppLayout>
  );
}
