// FolderDlg.cpp : implementation file
//

#include "stdafx.h"
#include "TestTcpIp.h"
#include "FolderDlg.h"


// CFolderDlg dialog

IMPLEMENT_DYNAMIC(CFolderDlg, CDialog)
CFolderDlg::CFolderDlg(int nChannel, TCHAR* pFolder, int nMin, int nMax, CWnd* pParent /*=NULL*/)
	: CDialog(CFolderDlg::IDD, pParent)
	, m_nChannel( nChannel )
	, m_nMin(nMin)
	, m_nMax(nMax)
	, m_szFolder(*pFolder)
{
	if ( m_nChannel < m_nMin )
		m_nChannel = m_nMin;
	if ( m_nChannel > m_nMax )
		m_nChannel = m_nMax;
}

CFolderDlg::~CFolderDlg()
{
}

void CFolderDlg::DoDataExchange(CDataExchange* pDX)
{
	CDialog::DoDataExchange(pDX);
	DDX_Text(pDX, IDC_CHANNEL, m_nChannel);
	DDV_MinMaxInt(pDX, m_nChannel, m_nMin, m_nMax);
	DDX_Control(pDX, IDC_CHANNEL_SPN, m_spnChannel);
	DDX_Text(pDX, IDC_FOLDER, m_szFolder);
	DDV_MaxChars(pDX, m_szFolder, 259);
}


BEGIN_MESSAGE_MAP(CFolderDlg, CDialog)
END_MESSAGE_MAP()


// CFolderDlg message handlers

BOOL CFolderDlg::OnInitDialog()
{
	CDialog::OnInitDialog();

	m_spnChannel.SetRange( m_nMin, m_nMax );

	return TRUE;  // return TRUE unless you set the focus to a control
	// EXCEPTION: OCX Property Pages should return FALSE
}
